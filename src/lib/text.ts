/**
 * Small, dependency-free text helpers shared across the lib layer. Pure — safe to
 * import anywhere (server or client).
 */

/** Read a string field from a parsed metadata object (or "" if missing/typed wrong). */
export function metaString(meta: Record<string, unknown> | null, key: string): string {
  const value = meta?.[key];
  return typeof value === "string" ? value : "";
}

/** Read a string[] field from a parsed metadata object (filters non-strings). */
export function metaStringArray(meta: Record<string, unknown> | null, key: string): string[] {
  const value = meta?.[key];
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

// Matches ANSI/VT escape sequences (ESC + CSI: cursor moves, colour, erase-line),
// e.g. the redraw codes `ollama run` emits to stdout.
const ANSI_RE = new RegExp("\\u001b\\[[0-9;?]*[ -/]*[@-~]", "g");

/** Remove ANSI escape sequences and carriage returns (e.g. from `ollama run`). */
export function stripAnsi(text: string): string {
  return text.replace(ANSI_RE, "").replace(/\r/g, "");
}

/** Escape HTML special characters for safe insertion into an HTML document. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
