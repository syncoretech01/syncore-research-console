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
  2: `This is the SECOND touch (a short follow-up a few days later). Open DIFFERENTLY from the first email — do not repeat the same observation about their site; just briefly note you're following up. Then give 3-4 bullet points (each on its OWN line starting with "- ") of specific things Syncore would do, then one honest line (no over-promising) and a soft call to action. ~130-190 words.`,
  3: `This is the THIRD and FINAL touch — a friendly break-up email. Do NOT pitch again, do NOT list services, and do NOT repeat the earlier observation about their site. Simply acknowledge you've reached out a couple of times, say you'll leave it there so you're not cluttering their inbox, and invite them to reply if the timing changes later. Warm and brief: ~60-100 words.`,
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

  // Only the opener gets the gap hook — otherwise all three emails open with the
  // same observation and the sequence reads repetitive.
  const hookLine =
    touch === 1 && gapHook
      ? `\nA REAL, specific hook to open with (it is TRUE — state it plainly, don't exaggerate): ${gapHook}`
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
- Line 1 is the subject: "Subject: <a short, specific subject>". The subject must NEVER be a greeting and must NEVER contain "{{first_name|there}}".
- Then a blank line, then the body, which STARTS with the greeting on its own line: "Hi {{first_name|there}},". NEVER greet with a name from their website (those are their staff/customers, not the recipient).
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
  const subject = extractSubject(clean);
  // Check the greeting/link/length against the BODY only — otherwise a greeting
  // that the model wrongly put in the Subject line would satisfy the check.
  const withoutSubject = clean.replace(/^\s*subject:.*$/gim, "").trim();
  const body = bodyWithoutSignature(withoutSubject, ctx.signature);

  // Subject line must exist, be a real subject (not the greeting), and be new.
  if (!subject) {
    problems.push('missing a "Subject:" line');
  } else {
    if (/^(hi|hello|hey|dear)\b/i.test(subject) || subject.includes("{{")) {
      problems.push(
        'the Subject line must be a real subject — never a greeting and never a merge tag like "{{first_name|there}}"',
      );
    }
    if (subject.length < 4 || subject.length > 90) {
      problems.push("the subject line should be roughly 4-90 characters");
    }
    if (priorSubjects.some((s) => normSubject(s) === normSubject(subject))) {
      problems.push("the subject line duplicates an earlier touch — use a distinct subject");
    }
  }

  // Signature present.
  const sigTail = ctx.signature.split("\n").filter(Boolean).pop() ?? "Syncore Tech";
  if (!clean.includes(sigTail) && !/Syncore Tech/i.test(clean)) {
    problems.push("missing the signature block at the end");
  }
  // Merge-tag greeting (never a scraped name) — must be in the BODY.
  if (!/\bHi\s+\{\{first_name\|there\}\}/i.test(withoutSubject)) {
    problems.push('the body must open with the greeting "Hi {{first_name|there}}," (on its own line, after the Subject)');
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

/**
 * Strip stray model scaffolding and normalize the mechanical slips a small model
 * repeatedly makes. These are deterministic formatting fixes — cheaper and more
 * reliable than spending another generation attempt on them:
 *   - code fences / a leading "Touch N" header
 *   - a doubled "Subject: Subject:" prefix
 *   - a bare "Hi there," greeting where the merge tag belongs (same rendered
 *     fallback, but restores personalization)
 */
export function cleanTouchOutput(raw: string): string {
  let t = raw.trim();
  t = t.replace(/^```[a-z]*\n?/i, "").replace(/\n?```$/i, "");
  t = t.replace(/^#{1,6}\s*touch\s*\d[^\n]*\n+/i, "");
  t = t.replace(/^\*\*?touch\s*\d[^\n]*\*\*?\n+/i, "");
  // "Subject: Subject: X" -> "Subject: X" (repeat until collapsed).
  while (/^\s*subject:\s*subject:/i.test(t)) {
    t = t.replace(/^(\s*subject:)\s*subject:\s*/i, "$1 ");
  }
  // Bare greeting on its own line -> the mail-merge greeting.
  t = t.replace(/^(?:hi|hello|hey)\s+there\s*[,!]?\s*$/gim, "Hi {{first_name|there}},");
  t = t.replace(/^(?:hi|hello|hey)\s*[,!]\s*$/gim, "Hi {{first_name|there}},");
  return t.trim();
}

/** Assemble the three validated touches into the saved sequence markdown body. */
export function assembleSequence(touchTexts: string[]): string {
  return touchTexts
    .map((t, i) => `### Touch ${i + 1}\n\n${t.trim()}`)
    .join("\n\n---\n\n");
}
