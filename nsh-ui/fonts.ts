// Importing a bundled font registers it before the first frame on every
// target (web and native); its default export is the family name to use.
import inter from "./assets/fonts/inter.woff2";
import jetbrainsMono from "./assets/fonts/jetbrains-mono.woff2";

export const UI_FONT = inter;
export const MONO_FONT = jetbrainsMono;
