/**
 * Client-safe niche-brief constants + types.
 *
 * Deliberately has NO node/server imports (no fs, path, or server-only libs) so
 * it can be imported into client components. The server-only schema, validation,
 * derivation, and file I/O live in `nicheBrief.ts`, which re-exports these.
 */

/** Contract version. Bump only alongside a coordinated CRM change. */
export const NICHE_BRIEF_VERSION = "1.0" as const;

/** The one filename the CRM looks for, written inside the project folder. */
export const NICHE_BRIEF_FILENAME = "niche-brief.json";

export const DECISIONS = ["TEST", "HOLD", "SKIP"] as const;
export type Decision = (typeof DECISIONS)[number];
