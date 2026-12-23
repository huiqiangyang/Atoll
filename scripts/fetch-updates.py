#!/usr/bin/env python3
"""Fetch an Atoll release into an atoll-server self-hosted update feed.

Downloads the release's `Atoll-<version>-update-feed.tar.gz` (the signed
manifest with relative URLs) and every file that manifest names from the same
GitHub release into the server's updates directory:

  ~/.atoll/updates          (or $ATOLL_SERVER_HOME/updates, or --dest <dir>)

Files are verified against the manifest's sizes and SHA-256 hashes, staged under
a temporary name and moved into place atomically. The signature and manifest are
written last, so a client never reads a manifest before the files it names.

Usage:
  scripts/fetch-updates.py                     # latest release
  scripts/fetch-updates.py --version 0.1.60    # a specific release
  scripts/fetch-updates.py --dest /srv/atoll/updates
  scripts/fetch-updates.py --platform android  # only Android + OTA package + notes
  scripts/fetch-updates.py --force             # re-download even when verified

Environment:
  GITHUB_TOKEN / GH_TOKEN   GitHub API token (higher rate limits, private repos)
  ATOLL_SERVER_HOME         Server home; the default dest is <home>/updates
  ATOLL_GH_API              GitHub API base (default https://api.github.com)

Requires only Python 3's standard library.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import tarfile
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

MANIFEST_NAME = "latest.json"
SIGNATURE_NAME = "latest.json.sig"
DEFAULT_REPO = "huiqiangyang/Atoll"
USER_AGENT = "atoll-fetch-updates"


class FetchError(Exception):
    pass


def log(message: str) -> None:
    print(message, flush=True)


def default_dest() -> Path:
    home = os.environ.get("ATOLL_SERVER_HOME")
    base = Path(home).expanduser() if home else Path.home() / ".atoll"
    return base / "updates"


def github_token() -> str | None:
    return os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN") or None


def request_headers(token: str | None, accept: str | None = None, url: str = "") -> dict[str, str]:
    headers = {"User-Agent": USER_AGENT}
    if accept:
        headers["Accept"] = accept
    if token and (not url or urllib.parse.urlsplit(url).hostname in ("api.github.com", "github.com")):
        headers["Authorization"] = f"Bearer {token}"
    return headers


class _NoCrossHostAuthRedirect(urllib.request.HTTPRedirectHandler):
    """Drop Authorization when a redirect leaves GitHub (signed asset CDN)."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        redirected = super().redirect_request(req, fp, code, msg, headers, newurl)
        if redirected is None:
            return None
        old_host = urllib.parse.urlsplit(req.full_url).hostname
        if urllib.parse.urlsplit(redirected.full_url).hostname != old_host:
            redirected.remove_header("Authorization")
        return redirected


_OPENER = urllib.request.build_opener(_NoCrossHostAuthRedirect)


def get_json(url: str, token: str | None) -> Any:
    req = urllib.request.Request(url, headers=request_headers(token, "application/vnd.github+json", url))
    try:
        with _OPENER.open(req, timeout=30) as resp:
            return json.load(resp)
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", "replace").strip()
        raise FetchError(f"GET {url}: HTTP {error.code} {error.reason}: {detail}") from error
    except urllib.error.URLError as error:
        raise FetchError(f"GET {url}: {error.reason}") from error


def fetch_release(api_base: str, repo: str, version: str, token: str | None) -> dict[str, Any]:
    base = api_base.rstrip("/")
    if version == "latest":
        url = f"{base}/repos/{repo}/releases/latest"
    else:
        tag = version if version.startswith("v") else f"v{version}"
        url = f"{base}/repos/{repo}/releases/tags/{tag}"
    release = get_json(url, token)
    if not isinstance(release, dict) or not release.get("tag_name"):
        raise FetchError(f"{url}: not a release response")
    if release.get("draft") or release.get("prerelease"):
        raise FetchError(f"{release['tag_name']}: release is a draft or prerelease")
    return release


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def asset_sha(asset: dict[str, Any]) -> str | None:
    digest = asset.get("digest")
    if isinstance(digest, str) and digest.startswith("sha256:"):
        return digest.split(":", 1)[1].lower() or None
    return None


def matches(path: Path, sha256: str | None, size: int | None) -> bool:
    if not path.is_file():
        return False
    if size is not None and path.stat().st_size != size:
        return False
    if sha256 and sha256_file(path) != sha256.lower():
        return False
    return True


def download(url: str, dest: Path, token: str | None, label: str) -> None:
    """Download `url` to `dest` (a temporary path), reporting progress."""
    req = urllib.request.Request(url, headers=request_headers(token, "application/octet-stream", url))
    tmp = dest.with_name(dest.name + ".part")
    try:
        with _OPENER.open(req, timeout=60) as resp, tmp.open("wb") as out:
            total_header = resp.headers.get("Content-Length")
            total = int(total_header) if total_header and total_header.isdigit() else None
            got = 0
            last_report = 0.0
            while True:
                chunk = resp.read(1 << 16)
                if not chunk:
                    break
                out.write(chunk)
                got += len(chunk)
                now = time.monotonic()
                if now - last_report >= 2.0:
                    last_report = now
                    if total:
                        log(f"  {label}: {got / 1e6:.1f} / {total / 1e6:.1f} MB ({got * 100 // total}%)")
                    else:
                        log(f"  {label}: {got / 1e6:.1f} MB")
        tmp.replace(dest)
    except urllib.error.HTTPError as error:
        tmp.unlink(missing_ok=True)
        raise FetchError(f"GET {url}: HTTP {error.code} {error.reason}") from error
    except urllib.error.URLError as error:
        tmp.unlink(missing_ok=True)
        raise FetchError(f"GET {url}: {error.reason}") from error
    except BaseException:
        tmp.unlink(missing_ok=True)
        raise


def flat_name(url: str) -> str:
    name = url[2:] if url.startswith("./") else url
    if not name or "/" in name or "\\" in name or "\x00" in name or name in (".", ".."):
        raise FetchError(f"manifest references a path, not a flat file name: {url!r}")
    return name


def manifest_files(manifest: dict[str, Any], platforms: list[str] | None) -> list[tuple[str, str | None, int | None]]:
    """The relative files the manifest names, as (name, sha256, size).

    `platforms` limits desktop/platform entries (`android`, `linux-x86_64`, ...);
    the OTA package and localized notes are always included.
    """
    files: dict[str, tuple[str | None, int | None]] = {}

    def add_raw(url: Any, sha: Any = None, size: Any = None) -> None:
        if not isinstance(url, str) or not url:
            raise FetchError(f"manifest has an invalid file URL: {url!r}")
        if "://" in url or url.startswith("//"):
            raise FetchError(f"manifest URL is not relative to its own server: {url!r}")
        name = flat_name(url)
        files[name] = (str(sha).lower() if sha else None, int(size) if isinstance(size, (int, float)) else None)

    for platform, asset in (manifest.get("platforms") or {}).items():
        if platforms and platform not in platforms:
            continue
        add_raw(asset.get("url"), asset.get("sha256"), asset.get("size"))
        for delta in asset.get("deltas") or []:
            add_raw(delta.get("url"), delta.get("sha256"), delta.get("size"))

    package = manifest.get("package")
    if package:
        add_raw(package.get("url"), package.get("sha256"), package.get("size"))
        for delta in package.get("deltas") or []:
            add_raw(delta.get("url"), delta.get("sha256"), delta.get("size"))

    for notes in (manifest.get("localizedNotes") or {}).values():
        add_raw(notes.get("url"), notes.get("sha256"), notes.get("size"))

    return [(name, sha, size) for name, (sha, size) in files.items()]


def read_feed(feed_path: Path) -> tuple[bytes, bytes]:
    data: dict[str, bytes] = {}
    with tarfile.open(feed_path, "r:gz") as tar:
        for member in tar.getmembers():
            if member.name in (MANIFEST_NAME, SIGNATURE_NAME) and member.isfile():
                extracted = tar.extractfile(member)
                if extracted is not None:
                    data[member.name] = extracted.read()
    missing = [name for name in (MANIFEST_NAME, SIGNATURE_NAME) if name not in data]
    if missing:
        raise FetchError(f"{feed_path.name} has no {' or '.join(missing)}")
    return data[MANIFEST_NAME], data[SIGNATURE_NAME]


def write_atomic(path: Path, data: bytes) -> None:
    tmp = path.with_name(f".{path.name}.tmp")
    tmp.write_bytes(data)
    tmp.replace(path)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Fetch an Atoll release into an atoll-server self-hosted update feed.",
        epilog=__doc__.splitlines()[0] if __doc__ else None,
    )
    parser.add_argument("--version", default="latest", help="Release tag or version (default: latest)")
    parser.add_argument("--repo", default=DEFAULT_REPO, help=f"GitHub repository (default: {DEFAULT_REPO})")
    parser.add_argument("--dest", type=Path, default=default_dest(), help=f"Updates directory (default: {default_dest()})")
    parser.add_argument(
        "--platform",
        action="append",
        default=None,
        metavar="NAME",
        help="Only this platform's files (repeatable; OTA package and notes are always fetched). "
        "Names: android, linux-x86_64, macos-aarch64, windows-x86_64",
    )
    parser.add_argument("--force", action="store_true", help="Re-download files that already verify")
    parser.add_argument(
        "--api-base",
        default=os.environ.get("ATOLL_GH_API", "https://api.github.com"),
        help="GitHub API base URL (default: $ATOLL_GH_API or https://api.github.com)",
    )
    args = parser.parse_args(argv)
    dest: Path = args.dest.expanduser()
    token = github_token()

    try:
        release = fetch_release(args.api_base, args.repo, args.version, token)
        tag = release["tag_name"]
        version = tag[1:] if tag.startswith("v") else tag
        feed_name = f"Atoll-{version}-update-feed.tar.gz"
        assets = {asset["name"]: asset for asset in release.get("assets") or [] if isinstance(asset, dict)}
        if feed_name not in assets:
            raise FetchError(
                f"{tag}: release has no {feed_name} (self-hosted update feed); "
                "releases before v0.1.60 do not carry one"
            )

        dest.mkdir(parents=True, exist_ok=True)
        log(f"Atoll {version} ({tag}) -> {dest}")

        with tempfile.TemporaryDirectory(prefix="atoll-feed-") as tmp:
            feed_path = Path(tmp) / feed_name
            log(f"Fetching {feed_name}")
            download(assets[feed_name]["browser_download_url"], feed_path, token, feed_name)
            manifest_bytes, signature_bytes = read_feed(feed_path)
            try:
                manifest = json.loads(manifest_bytes)
            except json.JSONDecodeError as error:
                raise FetchError(f"{feed_name}: invalid {MANIFEST_NAME}: {error}") from error

        manifest_platforms = sorted((manifest.get("platforms") or {}).keys())
        if args.platform:
            skipped = [p for p in manifest_platforms if p not in args.platform]
            if skipped:
                log(f"note: not fetching {', '.join(skipped)}; the manifest still lists them")
        wanted = manifest_files(manifest, args.platform)
        downloaded = 0
        verified = 0
        for name, manifest_sha, manifest_size in wanted:
            asset = assets.get(name)
            if asset is None:
                raise FetchError(f"{tag}: release has no asset named {name!r} (referenced by the manifest)")
            # The signed manifest's hash when it has one (the Android link entry
            # has none); else GitHub's release asset digest/size.
            sha256 = manifest_sha or asset_sha(asset)
            raw_size = asset.get("size")
            api_size = int(raw_size) if isinstance(raw_size, (int, float)) and not isinstance(raw_size, bool) else None
            size = manifest_size if manifest_size is not None else api_size
            path = dest / name
            if not args.force and matches(path, sha256, size):
                verified += 1
                continue
            log(f"Downloading {name}")
            staging = dest / f".{name}.new"
            try:
                download(asset["browser_download_url"], staging, token, name)
                if not matches(staging, sha256, size):
                    staging.unlink(missing_ok=True)
                    raise FetchError(
                        f"{name}: downloaded file does not match the manifest"
                        + (f" (sha256 expected {sha256})" if sha256 else "")
                    )
                staging.replace(path)
            finally:
                staging.unlink(missing_ok=True)
            downloaded += 1

        local_manifest = dest / MANIFEST_NAME
        local_signature = dest / SIGNATURE_NAME
        manifest_same = (
            local_manifest.is_file()
            and local_manifest.read_bytes() == manifest_bytes
            and local_signature.is_file()
            and local_signature.read_bytes() == signature_bytes
        )
        manifest_updated = args.force or not manifest_same
        if manifest_updated:
            # Files first, signature, manifest last: readers never see a manifest
            # whose files are not in place yet.
            if args.force or not local_signature.is_file() or local_signature.read_bytes() != signature_bytes:
                write_atomic(local_signature, signature_bytes)
            write_atomic(local_manifest, manifest_bytes)

        if downloaded == 0 and verified == len(wanted) and not manifest_updated:
            log(f"Up to date: Atoll {version} ({verified} files verified)")
        else:
            log(
                f"Updated {dest}: Atoll {version}, {downloaded} downloaded, "
                f"{verified} already verified, manifest {'updated' if manifest_updated else 'unchanged'}"
            )
        return 0
    except FetchError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
