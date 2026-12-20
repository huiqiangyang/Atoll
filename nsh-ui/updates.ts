// App self-updates via nsh/updater, driven by nsh.json's "updater" source
// (GitHub Releases). OTA first: a newer signed TSX package (checkForPackage,
// trusted by updater.packages.roots) runs from the next start without a new
// app build; when there is none, promptForUpdate offers the whole-app
// update (desktop downloads and installs; iOS/Android opens the release
// Compatibility gate: checkForPackage only offers a package whose
// minRuntime / build the running app meets, per the signed manifest.
// The client does not itself compare the server's advertised
// PROTOCOL_VERSION (ServerInfo / /api/health); a TSX package that needs a
// newer server protocol must be paired with a whole-app update instead.
// In a development run / on the web these resolve null: a no-op.
import { checkForPackage, downloadPackage, promptForUpdate, restartToPackage } from "nsh/updater";

/** OTA check: download a newer signed package and restart into it. */
async function checkForPackageUpdate(): Promise<boolean> {
  const update = await checkForPackage().catch(() => null);
  if (!update) return false;
  try {
    await downloadPackage();
  } catch {
    return false;
  }
  await restartToPackage().catch(() => {});
  return true;
}

/** Quiet background check at startup; shows nothing unless an update waits. */
export function checkForUpdatesQuietly(): void {
  void checkForPackageUpdate()
    .then((installed) => (installed ? undefined : promptForUpdate({ quiet: true })))
    .catch(() => {});
}

/** Manual "Check for Updates…" — OTA first, then the whole-app prompt. */
export function checkForUpdates(): void {
  void checkForPackageUpdate()
    .then((installed) => (installed ? undefined : promptForUpdate()))
    .catch(() => {});
}
