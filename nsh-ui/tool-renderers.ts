// Renderers for tool ids. Built-ins register at module load; plugin views
// register their own ids, so the tool shell never grows another `If` branch.
const renderers = new Map<string, () => any>();

export function registerToolRenderer(tool: string, render: () => any): void {
  renderers.set(tool, render);
}

export function unregisterToolRenderer(tool: string): void {
  renderers.delete(tool);
}

export function toolRenderer(tool: string): (() => any) | null {
  return renderers.get(tool) ?? null;
}
