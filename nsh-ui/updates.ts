// App self-updates via nsh/updater, driven by nsh.json's "updater" source
// (GitHub Releases). promptForUpdate shows NSH's built-in prompt: version,
// notes, Skip This Version / Remind Me Later / Install Update, and on
// desktop downloads and installs; on iOS/Android it opens the release URL.
// It never rejects, and a quiet check shows nothing when up to date,
// skipped, or the check fails. In a development run / on the web it is a
// no-op (checkForUpdate resolves null).
import { promptForUpdate } from "nsh/updater";

/** Quiet background check at startup; shows nothing unless an update waits. */
export function checkForUpdatesQuietly(): void {
  void promptForUpdate({ quiet: true }).catch(() => {});
}

/** Manual "Check for Updates…" — reports every outcome. */
export function checkForUpdates(): void {
  void promptForUpdate().catch(() => {});
}
