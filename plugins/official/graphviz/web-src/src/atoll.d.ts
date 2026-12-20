/** The IDE's frame bridge (`window.atoll`), injected before the page's scripts. */
interface AtollDocumentState {
  version: number;
  text: string;
}

interface AtollTextEdit {
  from: number;
  to: number;
  insert: string;
}

interface AtollFileFilter {
  name: string;
  extensions: string[];
}

interface AtollBridge {
  postMessage(text: string): void;
  onMessage(fn: (text: string) => void): void;
  readonly theme: { dark: boolean; vars: Readonly<Record<string, string>> } | null;
  onThemeChange(fn: (theme: { dark: boolean; vars: Readonly<Record<string, string>> }) => void): void;
  document: {
    /** `name`: the file's name, without its directory. */
    get(): Promise<AtollDocumentState & { readOnly: boolean; name: string }>;
    onChange(fn: (state: AtollDocumentState) => void): void;
    edit(version: number, edits: AtollTextEdit[]): Promise<{ version: number }>;
    replace(version: number, text: string): Promise<{ version: number }>;
  };
  saveFile(options: {
    name: string;
    data: string | Uint8Array | ArrayBuffer | Blob;
    filters?: AtollFileFilter[];
  }): Promise<string | null>;
  openFile(options?: { filters?: AtollFileFilter[] }): Promise<{ name: string; data: Uint8Array } | null>;
}

interface Window {
  atoll?: AtollBridge;
}
