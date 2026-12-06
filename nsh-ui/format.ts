// Shared date/time formatting for history, blame and commit details.
function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function formatDate(ms: number | null): string {
  if (!ms) return "";
  const date = new Date(ms);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatDateTime(ms: number | null): string {
  if (!ms) return "";
  const date = new Date(ms);
  return `${formatDate(ms)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatClock(ms: number): string {
  if (!ms) return "";
  const date = new Date(ms);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
