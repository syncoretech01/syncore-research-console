/**
 * Easy Mode job presets — the "what are you trying to do?" layer.
 *
 * Each preset is a thin mapping onto the existing research modes + service focus +
 * `generateChannelInputs` + prompt types. Picking a job preselects sensible
 * defaults so the user never has to think in terms of channels/tools. Pure and
 * client-safe (no Node imports), so it can be used directly in the form.
 */
import type { PromptType } from "./sourcePack";

export interface JobPreset {
  id: string;
  title: string;
  description: string;
  /** Research mode id (drives generateChannelInputs). */
  mode: string;
  /** Service-focus ids to pre-tick. */
  services: string[];
  /** Recommended prompt / source-pack type. */
  promptType: PromptType;
  /** Default result limit. */
  limit: number;
  /** What we suggest the user does after setup. */
  suggestedPath: "autopilot" | "manual";
  /** If set, the card routes to a different entry (e.g. Prospect mode). */
  route?: string;
}

/** Which section each job card belongs to in the "what are you trying to do?" UI. */
export const JOB_GROUP: Record<string, "leadgen" | "research"> = {
  "lead-pipeline": "leadgen",
  "lead-list": "leadgen",
  "cold-email": "leadgen",
  niche: "research",
  "client-meeting": "research",
  competitors: "research",
  "ad-angles": "research",
  "ad-teardown": "research",
  "seo-content": "research",
  technical: "research",
};

export const JOB_PRESETS: JobPreset[] = [
  {
    id: "lead-pipeline",
    title: "Run the full lead pipeline ✨",
    description: "Discover businesses in a niche and auto-build a cold-email brief for each new lead.",
    mode: "lead_list",
    services: ["lead_gen"],
    promptType: "strategy",
    limit: 5,
    suggestedPath: "autopilot",
    route: "/pipeline",
  },
  {
    id: "niche",
    title: "Validate a niche",
    description: "Is this market worth pursuing? Pain points, demand, competitors, saturation.",
    mode: "niche_validation",
    services: [],
    promptType: "master",
    limit: 8,
    suggestedPath: "autopilot",
  },
  {
    id: "client-meeting",
    title: "Prep for a client meeting",
    description: "Understand a client and their market before the call.",
    mode: "client_meeting_prep",
    services: [],
    promptType: "strategy",
    limit: 8,
    suggestedPath: "manual",
  },
  {
    id: "cold-email",
    title: "Personalize cold email",
    description: "Paste a prospect's domain and get a ready cold-email brief.",
    mode: "cold_email_personalization",
    services: [],
    promptType: "cold-email",
    limit: 8,
    suggestedPath: "manual",
    route: "/prospect",
  },
  {
    id: "lead-list",
    title: "Build a lead list",
    description: "Find decision-makers and local businesses to target (LinkedIn, Instagram, Facebook).",
    mode: "lead_list",
    services: ["lead_gen", "social"],
    promptType: "strategy",
    limit: 10,
    suggestedPath: "autopilot",
  },
  {
    id: "competitors",
    title: "Research competitors",
    description: "Break down competitors: positioning, pricing, and weaknesses.",
    mode: "competitor_deep_dive",
    services: [],
    promptType: "strategy",
    limit: 8,
    suggestedPath: "manual",
  },
  {
    id: "ad-angles",
    title: "Find ad / content angles",
    description: "Mine hooks, pain points, and creative angles from real buyer language.",
    mode: "ad_creative_hook_mining",
    services: ["creatives"],
    promptType: "creative-hooks",
    limit: 8,
    suggestedPath: "autopilot",
  },
  {
    id: "ad-teardown",
    title: "Competitor ad & creative teardown",
    description: "See what competitors are actually running — Instagram, Facebook, YouTube, X.",
    mode: "social_ad_teardown",
    services: ["creatives", "meta_ads"],
    promptType: "creative-hooks",
    limit: 8,
    suggestedPath: "autopilot",
  },
  {
    id: "seo-content",
    title: "SEO / content research",
    description: "Keywords, questions, and content angles to rank and publish against.",
    mode: "seo_content_research",
    services: ["seo", "content"],
    promptType: "master",
    limit: 8,
    suggestedPath: "manual",
  },
  {
    id: "technical",
    title: "Technical research",
    description: "Tools, open-source, code, and founder/technical discussion.",
    mode: "technical_github_research",
    services: [],
    promptType: "master",
    limit: 8,
    suggestedPath: "manual",
  },
];

export function jobPreset(id: string): JobPreset | undefined {
  return JOB_PRESETS.find((p) => p.id === id);
}

/** Suggest an editable project name like `niche-dental-implants-dubai-2026-06-28`. */
export function suggestProjectName(jobId: string, topic: string, market: string): string {
  const slug = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40);
  const date = new Date().toISOString().slice(0, 10);
  return [jobId, slug(topic), slug(market), date].filter(Boolean).join("-").replace(/-+/g, "-");
}
