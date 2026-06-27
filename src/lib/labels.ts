/**
 * Single source of truth for human-readable labels and UI option lists.
 *
 * Pure and client-safe: the only runtime import is `researchModes` (also pure).
 * Type-only imports of `Channel`/`PromptType`/`OutputType`/`ReportStyle` are
 * erased at build time, so importing this module into a client component never
 * pulls in the Node-dependent server libs.
 */
import type { Channel } from "./researchCommands";
import type { PromptType } from "./sourcePack";
import type { OutputType } from "./analysisOutputs";
import type { ReportStyle } from "./reportLibrary";
import { modeLabel, serviceLabel } from "./researchModes";

export { modeLabel, serviceLabel };
export type { PromptType, OutputType, ReportStyle };

/** Channel id → label. Re-exported by researchCommands for server use. */
export const CHANNEL_LABELS: Record<Channel, string> = {
  exa: "Exa Web Search",
  reddit: "Reddit Search",
  twitter: "Twitter/X Search",
  github_repos: "GitHub Repo Search",
  github_code: "GitHub Code Search",
  webpage: "Webpage Reader",
  youtube: "YouTube Transcript",
};

/** Label for any channel id (falls back to the id itself). */
export function channelLabel(id: string): string {
  return (CHANNEL_LABELS as Record<string, string>)[id] ?? id;
}

export const PROMPT_TYPE_OPTIONS: { id: PromptType; label: string }[] = [
  { id: "strategy", label: "Strategy Analysis" },
  { id: "cold-email", label: "Cold Email" },
  { id: "creative-hooks", label: "Creative Hooks" },
  { id: "master", label: "Master Analysis" },
];

export const OUTPUT_TYPE_OPTIONS: { id: OutputType; label: string }[] = [
  { id: "strategy", label: "Strategy" },
  { id: "cold-email", label: "Cold Email" },
  { id: "creative-hooks", label: "Creative Hooks" },
  { id: "master", label: "Master" },
  { id: "custom", label: "Custom" },
];

export const REPORT_STYLE_OPTIONS: { id: ReportStyle; label: string }[] = [
  { id: "internal", label: "Internal" },
  { id: "client", label: "Client" },
];
