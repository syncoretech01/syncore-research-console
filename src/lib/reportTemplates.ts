/**
 * Syncore report templates — structured "deliverable" instructions mapped to
 * service focus. A template is just a richer instruction block: it tells the AI
 * exactly which sales asset to produce and to ground every claim in the research
 * (no fabricated numbers). Pure / client-safe — used to drive the Source Pack's
 * instruction block via `customInstructions`.
 */
export interface ReportTemplate {
  id: string;
  title: string;
  description: string;
  /** Service-focus ids this template serves (for surfacing/filtering). */
  services: string[];
  /** The structured deliverable instructions the AI should fill. */
  instructions: string;
}

const GROUND =
  "Use ONLY the research in this pack. Ground every claim in a specific source (name the file/section). If evidence for a section is missing or thin, say so explicitly — do not invent facts, numbers, or quotes.";

export const REPORT_TEMPLATES: ReportTemplate[] = [
  {
    id: "niche-opportunity",
    title: "Niche Opportunity Report",
    description: "Is this niche worth pursuing? Demand, pain, competition, and the play.",
    services: [],
    instructions: `Produce a Niche Opportunity Report:

1. Executive verdict (Pursue / Watch / Pass) with a one-line reason
2. Top customer pain points (with evidence)
3. Buying-intent signals
4. Competitor landscape & weaknesses
5. Saturation / difficulty
6. Best Syncore offer angle for this niche
7. Recommended next actions

${GROUND}`,
  },
  {
    id: "client-meeting-brief",
    title: "Client Meeting Brief",
    description: "Walk into the call prepared: their business, market, and talking points.",
    services: [],
    instructions: `Produce a Client Meeting Brief:

1. Company snapshot (what they do, who they serve)
2. Their market & main competitors
3. Likely problems / gaps you can help with
4. Smart questions to ask on the call
5. Opportunities by channel (Ads / SEO / Website / GBP)
6. A suggested Syncore angle to propose

${GROUND}`,
  },
  {
    id: "prospect-cold-email",
    title: "Prospect Cold Email Brief",
    description: "A ready cold-email kit for one prospect.",
    services: ["lead_gen"],
    instructions: `Produce a Prospect Cold Email Brief:

1. Company summary (1–2 sentences)
2. Likely pain points (with the evidence behind each)
3. Relevant Syncore services for them
4. 3 cold-email angles
5. 5 subject lines
6. A personalized opening line that references something specific
7. A specific, non-generic offer
8. Why this angle fits (the evidence)

${GROUND}`,
  },
  {
    id: "competitor-breakdown",
    title: "Competitor Breakdown",
    description: "How a competitor positions, prices, and where they're weak.",
    services: [],
    instructions: `Produce a Competitor Breakdown:

1. Positioning & primary offer
2. Pricing / packaging (only if found)
3. Strengths
4. Weaknesses & gaps to exploit
5. Messaging & creative angles they use
6. How a challenger should differentiate

${GROUND}`,
  },
  {
    id: "ad-angles",
    title: "Ad Angles Report",
    description: "Hooks, angles, and copy grounded in real buyer language.",
    services: ["google_ads", "meta_ads", "creatives"],
    instructions: `Produce an Ad Angles Report:

1. Core pain points to target
2. 8–10 ad hooks (short, scroll-stopping)
3. 3 angle themes with the emotion behind each
4. Pain-point-based copy lines
5. Reel / carousel ideas
6. Objections to pre-empt

${GROUND}`,
  },
  {
    id: "website-audit",
    title: "Website Audit Research Brief",
    description: "Conversion and messaging gaps from the pages we read.",
    services: ["website"],
    instructions: `Produce a Website Audit Research Brief (from the pages in this pack):

1. First-impression / clarity issues
2. Messaging & value-proposition gaps
3. Conversion blockers (CTAs, trust, friction)
4. Missing pages / content
5. Quick wins vs. bigger projects
6. Suggested Syncore website scope

${GROUND}`,
  },
  {
    id: "seo-opportunity",
    title: "SEO Opportunity Brief",
    description: "Content and keyword opportunities from the research.",
    services: ["seo"],
    instructions: `Produce an SEO Opportunity Brief:

1. Themes / topics with demand (from the research)
2. Content gaps vs. competitors
3. High-intent keyword directions
4. Quick-win content ideas
5. A 90-day content direction
6. Suggested Syncore SEO scope

${GROUND}`,
  },
  {
    id: "automation-opportunity",
    title: "Automation Opportunity Brief",
    description: "CRM / lead-gen / workflow automation openings.",
    services: ["crm", "lead_gen"],
    instructions: `Produce an Automation Opportunity Brief:

1. Manual / repetitive processes worth automating
2. Lead capture & follow-up gaps
3. CRM / pipeline opportunities
4. Tools or integrations that fit (from the research)
5. A phased automation roadmap
6. Suggested Syncore automation scope

${GROUND}`,
  },
];

export function reportTemplate(id: string): ReportTemplate | undefined {
  return REPORT_TEMPLATES.find((t) => t.id === id);
}
