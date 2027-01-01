// App self-updates from the atoll-server this window is connected to: its
// `/updates/` feed (`latest.json`, `latest.json.sig`, the OTA package and the
// app archives). nsh.json opts into a feed chosen at run time
// (`"source": "runtime"`), so the update requests go to the server over the
// same network as the workbench, with no dependency on GitHub Releases from
// the client's device.
//
// OTA first: a newer signed TSX package (`checkForPackage`) runs from the
// next start without a new app build. When no package is offered,
// `checkForUpdate` offers a new app build: desktop downloads and restarts;
// Android/iOS open the archive's URL for the user to install.
import { openUrl } from "nsh";
import {
  checkForPackage,
  checkForUpdate,
  downloadPackage,
  downloadUpdate,
  installAndRestart,
  restartToPackage,
  runningPackage,
  shellInfo,
} from "nsh/updater";
import { startProgress } from "./progress";
import { errorText, rpc } from "./rpc";
import { showNotice } from "./workbench";

type AppUpdate = NonNullable<Awaited<ReturnType<typeof checkForUpdate>>>;

/** Whether this run is the browser build, whose updates are the server's deploy. */
function isWebClient(): boolean {
  const base = import.meta.url;
  return base.startsWith("http:") || base.startsWith("https:");
}

/** The manifest URL on the connected server (`<server>/updates/latest.json`). */
function feedUrl(): string | null {
  const base = rpc.serverHttpBase;
  if (!base) return null;
  try {
    return new URL("updates/latest.json", base).toString();
  } catch {
    return null;
  }
}

function isUnavailable(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: string }).code === "ERR_FEATURE_UNAVAILABLE_ON_PLATFORM"
  );
}

function bytesLabel(received: number, total: number | null | undefined): string {
  const mb = (n: number) => `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return total ? `${mb(received)} / ${mb(total)}` : mb(received);
}

/** The running workbench version: the OTA package's when one runs, else the
 *  installed app's; empty on the web and on runtimes without version info. */
export function workbenchVersion(): string {
  try {
    const running = runningPackage();
    if (running?.version) return running.version;
    const shell = shellInfo();
    if (shell?.version) return shell.version;
  } catch {
    /* older runtimes and the web have no shell info */
  }
  return "";
}

/** OTA: download a newer signed package from the server feed. `true`: handled
 *  (downloaded and restarting, or waiting for the next start). */
async function installPackage(quiet: boolean, url: string): Promise<boolean> {
  const update = await checkForPackage({ url }).catch((error: unknown) => {
    if (quiet) return null;
    throw error;
  });
  if (!update) return false;
  const progress = quiet ? null : startProgress(`Updating to Atoll ${update.version}`);
  try {
    await downloadPackage(({ received, total }) => {
      progress?.set(total ? received / total : null, bytesLabel(received, total));
    });
  } catch (error) {
    progress?.fail(`Update failed: ${errorText(error)}`);
    if (quiet) return false;
    throw error;
  }
  try {
    await restartToPackage();
    progress?.finish(`Restarting into Atoll ${update.version}`);
  } catch (error) {
    if (!isUnavailable(error)) {
      progress?.fail(`Update failed: ${errorText(error)}`);
      if (!quiet) throw error;
      return true;
    }
    // Runtimes before NSH 0.12 cannot restart on Android and iOS: the
    // downloaded package runs from the app's next start.
    progress?.finish(`Atoll ${update.version} will run on the next start`);
    if (!quiet) showNotice(`Restart Atoll to run ${update.version}`);
  }
  return true;
}

/** Whole-app update where the app can install it (desktop): download and
 *  restart into the new build. */
async function downloadAppUpdate(update: AppUpdate): Promise<void> {
  const progress = startProgress(`Downloading Atoll ${update.version}`);
  try {
    await downloadUpdate(({ received, total }) => {
      progress.set(total ? received / total : null, bytesLabel(received, total));
    });
    progress.set(null, "Installing…");
    await installAndRestart();
    progress.finish(`Installed Atoll ${update.version}`);
  } catch (error) {
    progress.fail(`Update failed: ${errorText(error)}`);
  }
}

function openDownload(update: AppUpdate): void {
  void openUrl(update.url).catch((error: unknown) => {
    showNotice(`Cannot open the download: ${errorText(error)}`, { kind: "error" });
  });
}

function offerAppUpdate(update: AppUpdate): void {
  const action = update.canInstall ? "Install" : "Download";
  showNotice(`Atoll ${update.version} is available`, {
    actionLabel: action,
    onAction: () => {
      if (update.canInstall) void downloadAppUpdate(update);
      else openDownload(update);
    },
  });
}

async function runCheck(quiet: boolean): Promise<void> {
  if (isWebClient()) {
    if (!quiet) showNotice("The web workbench updates with the server");
    return;
  }
  const url = feedUrl();
  if (!url) {
    if (!quiet) showNotice("Not connected to the server", { kind: "error" });
    return;
  }
  if (await installPackage(quiet, url)) return;
  const update = await checkForUpdate({ url }).catch((error: unknown) => {
    if (quiet) return null;
    throw error;
  });
  if (!update) {
    if (!quiet) showNotice("Atoll is up to date");
    return;
  }
  if (quiet) {
    offerAppUpdate(update);
    return;
  }
  if (update.canInstall) {
    await downloadAppUpdate(update);
    return;
  }
  // Android/iOS: open the new build's download URL in the browser.
  showNotice(`Opening the Atoll ${update.version} download…`);
  await openUrl(update.url);
}

/** Quiet background check at startup: installs/offers silently. */
export function checkForUpdatesQuietly(): void {
  void runCheck(true).catch(() => {});
}

/** Manual "Check for Updates…": reports failures and "up to date". */
export function checkForUpdates(): void {
  void runCheck(false).catch((error: unknown) => {
    showNotice(`Update check failed: ${errorText(error)}`, { kind: "error" });
  });
}
