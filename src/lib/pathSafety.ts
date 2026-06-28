/**
 * Shared path-safety helpers. Every read/write in the app is scoped to
 * {@link RESEARCH_ROOT} (C:\research) and uses these to reject path traversal and
 * confirm containment. Server-only (imports node:path) — never import into client
 * components.
 */
import path from "node:path";
import { RESEARCH_ROOT } from "./fileUtils";

/**
 * A safe id is a single path segment: a folder name or filename used only as a
 * lookup key. Rejects traversal (`..`) and any separators / drive markers.
 */
export function isValidSegment(id: string): boolean {
  if (!id || typeof id !== "string") return false;
  if (id.startsWith(".")) return false; // no dot-folders (e.g. the .syncore config dir)
  return !(id.includes("..") || id.includes("/") || id.includes("\\") || id.includes(":"));
}

/** True when `target` is inside (or equal to) `root` (case-insensitive on Windows). */
export function isInside(root: string, target: string): boolean {
  const r = path.resolve(root).toLowerCase();
  const t = path.resolve(target).toLowerCase();
  return t === r || t.startsWith(r + path.sep);
}

/** Resolve a project id to an absolute path strictly *inside* RESEARCH_ROOT. */
export function resolveProjectPath(id: string): string | null {
  if (!isValidSegment(id)) return null;
  const root = path.resolve(RESEARCH_ROOT);
  const full = path.resolve(root, id);
  const prefix = root.toLowerCase() + path.sep;
  if (!full.toLowerCase().startsWith(prefix)) return null;
  return full;
}
