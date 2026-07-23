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
  /** Signature block appended to every generated cold email. */
  emailSignature: string;
  /** Google PageSpeed Insights API key (free) — makes the mobile-speed signal
   * dependable instead of rate-limited. Blank = keyless (best-effort). */
  pageSpeedApiKey: string;
  /** Explicit paths for any whitelisted tool, keyed by command name. */
  toolOverrides: Record<string, string>;
  /** Telegram bot token for digest push (optional; blank = disabled). */
  telegramBotToken: string;
  /** Telegram chat id digests are sent to (optional; blank = disabled). */
  telegramChatId: string;
}

/** Default description of what Syncore Tech sells (operator-editable in Settings). */
export const DEFAULT_SYNCORE_SERVICES = `Syncore Tech is a digital growth, technology, and revenue company — not just a marketing agency. We build complete growth systems and can deliver any of the following FOR a client (pick the 1-2 most relevant to each prospect):

WEBSITES & E-COMMERCE — custom business, lead-gen, and service websites; redesigns; landing pages; WordPress, Shopify, Webflow, Wix, Next.js/React; e-commerce stores (Shopify/WooCommerce/Magento); conversion-rate optimization; speed/UX optimization; hosting & maintenance.
SOFTWARE & APPS — custom web apps, SaaS/MVP builds, customer/vendor/employee portals, dashboards, booking/scheduling/quoting/order systems, iOS/Android/cross-platform apps, API & systems integration.
BRANDING & CREATIVE — brand strategy, logo & visual identity, brand guidelines, sales collateral, pitch/investor decks, graphic design, social creative, video & motion editing.
SEO — technical, on-page, off-page, and local SEO; content SEO; Google Business Profile; AI/answer-engine optimization.
PAID ADS — Google Ads (Search/PMax/Shopping/YouTube), Microsoft Ads, Meta (Facebook/Instagram), LinkedIn, TikTok, programmatic; full paid-media management, tracking & attribution.
SOCIAL & CONTENT — social media management & content, blogs/long-form, website & ad copywriting, email & SMS marketing.
LEAD GEN & OUTBOUND — B2B lead research, data enrichment & email verification, cold-email infrastructure & multi-touch campaigns, LinkedIn prospecting, cold calling, appointment setting.
CRM & REVENUE OPS — HubSpot/Salesforce/Zoho/GoHighLevel setup, CRM data cleanup & automation, pipeline design, revenue & marketing operations, reporting dashboards.
AUTOMATION & AI — workflow automation (Zapier/Make/n8n), AI assistants/chatbots/agents, AI integrations (OpenAI/Anthropic), AI-assisted sales & marketing.
DATA & ANALYTICS — data consolidation & warehousing, BI dashboards (GA4, Looker, Power BI), conversion-rate optimization, reputation management.
ALSO — technology consulting, cloud/hosting/deployment, QA, white-label services, dedicated teams, and productized packages (Local Business Growth Engine, B2B Outbound Engine, Brand Launch, E-commerce Growth, Sales Ops System, Custom Growth OS, Fractional Growth Team).

Industry experience: logistics/trucking (dispatch, freight brokers, carriers), local service businesses, construction & home services, automotive, healthcare/clinics, e-commerce/retail, professional services, and SaaS/tech.

Syncore delivers these to help the client get more customers, convert more opportunities, and operate more efficiently. Never offer the prospect their own trade back to them — offer a Syncore service that grows THEIR business.`;

/** Default cold-email signature block (operator should set the real rep + phone). */
export const DEFAULT_EMAIL_SIGNATURE = `Best,
Alex Carter
Growth Consultant | Syncore Tech
syncoretech.com`;

export const DEFAULT_CONFIG: AppConfig = {
  ytDlpPath: "",
  jinaBase: "https://r.jina.ai/",
  defaultLimit: 8,
  defaultSubLangs: "en-orig,en",
  ollamaModel: "",
  syncoreServices: DEFAULT_SYNCORE_SERVICES,
  emailSignature: DEFAULT_EMAIL_SIGNATURE,
  pageSpeedApiKey: "",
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
  c.emailSignature =
    typeof c.emailSignature === "string" && c.emailSignature.trim()
      ? c.emailSignature.trim()
      : DEFAULT_EMAIL_SIGNATURE;
  c.pageSpeedApiKey = typeof c.pageSpeedApiKey === "string" ? c.pageSpeedApiKey.trim() : "";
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
