/**
 * Per-touch email writing + QA (Read → Match → Write pipeline, step 4).
 *
 * Instead of asking a small local model to write all three emails at once (which
 * overloads it — dropped rules, inverted roles), we generate ONE email per call
 * with a focused prompt, then run a deterministic QA check on it and, on failure,
 * re-generate with the specific problems fed back. This turns "usually right"
 * into "reliably right".
 *
 * Pure prompt builders + validators (no network) so they are unit-testable; the
 * generate/repair loop that calls Ollama lives in siteBrief.ts.
 */
import type { BusinessProfile } from "./businessProfile";

export type Touch = 1 | 2 | 3;
export const TOUCHES: Touch[] = [1, 2, 3];

export interface EmailContext {
  profile: BusinessProfile;
  /** Short site slice for extra voice/detail. */
  siteContent: string;
  /** The single Syncore offer to pitch (from the MATCH stage). */
  serviceToOffer: string;
  /** A real, TRUE gap the email may open with ("" if none). */
  gapHook: string;
  /** Signature block appended to every email. */
  signature: string;
  market?: string;
}

/** Known Syncore service terms — used to check an email actually names the offer. */
const SERVICE_TERMS = [
  "google ads",
  "meta ads",
  "facebook",
  "instagram",
  "local seo",
  "seo",
  "website",
  "landing page",
  "lead",
  "shopping",
  "social media",
  "content",
  "crm",
  "automation",
  "branding",
  "e-commerce",
  "online sales",
  "conversion",
];

/** Which service terms the chosen offer contains (the email must name one). */
export function expectedServiceTerms(serviceToOffer: string): string[] {
  const lower = serviceToOffer.toLowerCase();
  return SERVICE_TERMS.filter((t) => lower.includes(t));
}

const TOUCH_INSTRUCTIONS: Record<Touch, string> = {
  1: `This is the FIRST touch (day 0). Include NO link or URL anywhere in the body. Open with a sharp, specific QUESTION about their business, then ONE sentence on how the offer gets them more customers, then a soft qualifying question. ~80-120 words. Do not thank them or reply to them — you are initiating contact.`,
  2: `This is the SECOND touch (a short follow-up a few days later). Briefly reference following up, then give 3-4 bullet points (each on its OWN line starting with "- ") of specific things Syncore would do, then one honest line (no over-promising) and a soft call to action. ~130-190 words.`,
  3: `This is the THIRD touch (a friendly, low-pressure breakup). Keep it short, respectful, and leave the door open. ~70-110 words.`,
};

/**
 * Build the prompt for ONE touch. `priorProblems` (from a failed QA check) is fed
 * back so the retry fixes exactly what was wrong. Pure.
 */
export function buildTouchPrompt(touch: Touch, ctx: EmailContext, priorProblems: string[] = []): string {
  const { profile, serviceToOffer, gapHook, signature, siteContent } = ctx;
  const business = profile.business;
  const market = (ctx.market ?? "").trim();
  const marketLine = market ? ` (they operate in ${market})` : "";

  const facts = [
    `- Industry: ${profile.industry || "unknown"}`,
    profile.location ? `- Location: ${profile.location}` : "",
    `- What they do: ${profile.summary}`,
    profile.services.length ? `- Their own services: ${profile.services.slice(0, 6).join("; ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const hookLine = gapHook
    ? `\nA REAL, specific hook you may open with (it is TRUE — state it plainly, don't exaggerate): ${gapHook}`
    : "";

  const fix = priorProblems.length
    ? `\nYOUR PREVIOUS ATTEMPT FAILED these checks — you MUST fix every one:\n${priorProblems.map((p) => `- ${p}`).join("\n")}\n`
    : "";

  return `You are Alex, a growth consultant at Syncore Tech (syncoretech.com), a digital marketing & growth agency. You write ONE cold email FROM Syncore TO a prospect business — never from the prospect's side, and never a reply.

PROSPECT: ${business}${marketLine}
FACTS (personalize from these — they describe the PROSPECT'S business, not Syncore's):
${facts}${hookLine}

THE OFFER (pitch ONLY this — a Syncore service that gets them more customers; NEVER their own trade/operations): ${serviceToOffer}

More of their site content for voice/detail:
"""
${siteContent}
"""

Rules:
- Start with a Subject line ("Subject: ..."), then the body.
- Greeting is exactly "Hi {{first_name|there}}," — a mail-merge tag. NEVER greet with a name from their website (those are their staff/customers, not the recipient).
- Ground the email in a specific detail from the FACTS above. Honest and consultative — no hype, no fake numbers, no "guaranteed results".
- End with EXACTLY this signature (do not change it):
${signature}

${TOUCH_INSTRUCTIONS[touch]}
${fix}
Output ONLY this one email (Subject line, body, signature). No "Touch N" header, no commentary.`;
}

export interface TouchValidation {
  ok: boolean;
  problems: string[];
}

/** Pull the "Subject: ..." line from a generated email ("" if absent). */
export function extractSubject(text: string): string {
  const m = text.match(/^\s*subject:\s*(.+)$/im);
  return m ? m[1].trim() : "";
}

const normSubject = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Strip the signature so link/length checks look only at the message itself. */
function bodyWithoutSignature(text: string, signature: string): string {
  let body = text;
  if (signature) body = body.split(signature).join(" ");
  // Also drop the sender's own domain wherever it appears (it is not a "link").
  return body.replace(/syncoretech\.com/gi, "");
}

const LINK_RE = /(https?:\/\/|www\.|\b[\w-]{2,}\.(?:com|net|io|co|org|us|ai|app|shop|store|biz)\b)/i;
const REPLY_OPENER_RE = /^\s*(thank you (for|so much)|thanks (for|so much)|i appreciate your (response|reply|email)|great to hear)/im;

/**
 * Deterministic QA for one generated touch. Returns the problems to feed back
 * into a repair attempt. Pure.
 */
export function validateTouch(
  touch: Touch,
  text: string,
  ctx: EmailContext,
  priorSubjects: string[] = [],
): TouchValidation {
  const problems: string[] = [];
  const clean = text.trim();
  const body = bodyWithoutSignature(clean, ctx.signature);

  // Subject line must be distinct from earlier touches.
  const subject = extractSubject(clean);
  if (subject && priorSubjects.some((s) => normSubject(s) === normSubject(subject))) {
    problems.push("the subject line duplicates an earlier touch — use a distinct subject");
  }

  // Signature present.
  const sigTail = ctx.signature.split("\n").filter(Boolean).pop() ?? "Syncore Tech";
  if (!clean.includes(sigTail) && !/Syncore Tech/i.test(clean)) {
    problems.push("missing the signature block at the end");
  }
  // Merge-tag greeting (never a scraped name).
  if (!/\bHi\s+\{\{first_name\|there\}\}/i.test(clean)) {
    problems.push('greeting must be exactly "Hi {{first_name|there}},"');
  }
  // Names the offered service.
  const terms = expectedServiceTerms(ctx.serviceToOffer);
  if (terms.length && !terms.some((t) => clean.toLowerCase().includes(t))) {
    problems.push(`the email must name the offer (${ctx.serviceToOffer})`);
  }
  // Length sanity.
  const words = body.split(/\s+/).filter(Boolean).length;
  if (words < 25) problems.push("the email is too short");
  if (words > 340) problems.push("the email is too long");

  // Touch-1-specific rules.
  if (touch === 1) {
    if (LINK_RE.test(body)) problems.push("Touch 1 must contain NO link or URL in the body");
    if (REPLY_OPENER_RE.test(body)) {
      problems.push("Touch 1 reads like a reply — it must INITIATE contact, not thank/respond to them");
    }
  }

  return { ok: problems.length === 0, problems };
}

/** Strip stray model scaffolding (code fences, a leading "Touch N" header). */
export function cleanTouchOutput(raw: string): string {
  let t = raw.trim();
  t = t.replace(/^```[a-z]*\n?/i, "").replace(/\n?```$/i, "");
  t = t.replace(/^#{1,6}\s*touch\s*\d[^\n]*\n+/i, "");
  t = t.replace(/^\*\*?touch\s*\d[^\n]*\*\*?\n+/i, "");
  return t.trim();
}

/** Assemble the three validated touches into the saved sequence markdown body. */
export function assembleSequence(touchTexts: string[]): string {
  return touchTexts
    .map((t, i) => `### Touch ${i + 1}\n\n${t.trim()}`)
    .join("\n\n---\n\n");
}
