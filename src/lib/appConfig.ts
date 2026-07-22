/**
 * App-level configuration, stored at C:\research\.syncore\config.json.
 *
 * This is the one app-level (non-project) location we read/write, kept inside
 * RESEARCH_ROOT. Lets the user override tool paths, the Jina reader endpoint, and
 * defaults without code changes. `getConfig()` is synchronous (cached) so the
 * command builders and runner can consult it cheaply.
 */
import { promises as fs, readFileSync } from "node:fs";
import path from "node:path";
import { RESEARCH_ROOT } from "./fileUtils";

export interface AppConfig {
  /** Explicit yt-dlp path ("" = auto-detect). */
  ytDlpPath: string;
  /** Jina reader base (used by the Webpage Reader). Always ends with "/". */
  jinaBase: string;
  /** Default result limit seeded into the research form (1-20). */
  defaultLimit: number;
  /** Default YouTube transcript languages. */
  defaultSubLangs: string;
  /** Default Ollama model for local analysis (Phase 5). */
  ollamaModel: string;
  /**
   * What Syncore Tech actually sells — the authoritative capability list the
   * cold-email generator is allowed to offer. Prevents the model inventing
   * services Syncore can't deliver (software, TMS, inventory systems, …).
   */
  syncoreServices: string;
  /** Explicit paths for any whitelisted tool, keyed by command name. */
  toolOverrides: Record<string, string>;
  /** Telegram bot token for digest push (optional; blank = disabled). */
  telegramBotToken: string;
  /** Telegram chat id digests are sent to (optional; blank = disabled). */
  telegramChatId: string;
}

/** Default description of what Syncore Tech sells (operator-editable in Settings). */
export const DEFAULT_SYNCORE_SERVICES = `Syncore Tech is a done-for-you digital marketing & web agency. We ONLY sell these services:
- Google Ads management (Search, Performance Max, Display, retargeting)
- Meta (Facebook & Instagram) Ads
- Ad creatives & short-form video / reels
- Website design & development, landing pages, and conversion-rate optimization (CRO)
- SEO (technical, on-page, and local SEO)
- Google Business Profile setup & optimization
- Lead-generation systems (funnels, lead capture forms, call/lead tracking)
- CRM setup & marketing automation (email/SMS follow-up)
- Organic social media management
- Content marketing

We are NOT a software vendor. We do NOT build or resell products, apps, platforms, TMS, inventory/logistics systems, or any industry-specific tooling. We deliver marketing services FOR the client's business.`;

export const DEFAULT_CONFIG: AppConfig = {
  ytDlpPath: "",
  jinaBase: "https://r.jina.ai/",
  defaultLimit: 8,
  defaultSubLangs: "en-orig,en",
  ollamaModel: "",
  syncoreServices: DEFAULT_SYNCORE_SERVICES,
  toolOverrides: {},
  telegramBotToken: "",
  telegramChatId: "",
};

const CONFIG_DIR = path.join(RESEARCH_ROOT, ".syncore");
export const CONFIG_FILE_PATH = path.join(CONFIG_DIR, "config.json");

let cache: AppConfig | null = null;

/** Merge partial/unknown input over defaults and normalise every field. */
function normalize(input: Partial<AppConfig> | null | undefined): AppConfig {
  const c = { ...DEFAULT_CONFIG, ...(input ?? {}) };

  const limit = Math.round(Number(c.defaultLimit));
  c.defaultLimit = Number.isFinite(limit) ? Math.min(20, Math.max(1, limit)) : DEFAULT_CONFIG.defaultLimit;

  c.jinaBase =
    typeof c.jinaBase === "string" && c.jinaBase.trim() ? c.jinaBase.trim() : DEFAULT_CONFIG.jinaBase;
  if (!c.jinaBase.endsWith("/")) c.jinaBase += "/";

  c.defaultSubLangs =
    typeof c.defaultSubLangs === "string" && c.defaultSubLangs.trim()
      ? c.defaultSubLangs.trim()
      : DEFAULT_CONFIG.defaultSubLangs;

  c.ytDlpPath = typeof c.ytDlpPath === "string" ? c.ytDlpPath.trim() : "";
  c.ollamaModel = typeof c.ollamaModel === "string" ? c.ollamaModel.trim() : "";
  c.syncoreServices =
    typeof c.syncoreServices === "string" && c.syncoreServices.trim()
      ? c.syncoreServices.trim()
      : DEFAULT_SYNCORE_SERVICES;
  c.telegramBotToken = typeof c.telegramBotToken === "string" ? c.telegramBotToken.trim() : "";
  c.telegramChatId = typeof c.telegramChatId === "string" ? c.telegramChatId.trim() : "";

  c.toolOverrides =
    c.toolOverrides && typeof c.toolOverrides === "object"
      ? Object.fromEntries(
          Object.entries(c.toolOverrides).filter(
            ([k, v]) => typeof k === "string" && typeof v === "string" && v.trim() !== "",
          ),
        )
      : {};

  return c;
}

/** Current config (cached for the life of the process; updated on save). */
export function getConfig(): AppConfig {
  if (cache) return cache;
  try {
    cache = normalize(JSON.parse(readFileSync(CONFIG_FILE_PATH, "utf8")));
  } catch {
    cache = normalize(null);
  }
  return cache;
}

/** Merge a partial update into the saved config and persist it. */
export async function saveConfig(input: Partial<AppConfig>): Promise<AppConfig> {
  const merged = normalize({ ...getConfig(), ...input });
  await fs.mkdir(CONFIG_DIR, { recursive: true });
  await fs.writeFile(CONFIG_FILE_PATH, `${JSON.stringify(merged, null, 2)}\n`, "utf8");
  cache = merged;
  return merged;
}

/** Drop the cache so the next read reflects on-disk changes. */
export function reloadConfig(): void {
  cache = null;
}
