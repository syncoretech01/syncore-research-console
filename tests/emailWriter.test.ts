import { describe, it, expect } from "vitest";
import {
  buildTouchPrompt,
  validateTouch,
  expectedServiceTerms,
  cleanTouchOutput,
  assembleSequence,
  extractSubject,
  type EmailContext,
} from "@/lib/emailWriter";
import type { BusinessProfile } from "@/lib/businessProfile";

const profile: BusinessProfile = {
  business: "Acme Freight",
  host: "acme.com",
  industry: "Logistics & Transportation",
  industryKey: "logistics",
  isLocal: true,
  hasOnlineStore: false,
  hasBlog: false,
  hasBookingOrQuote: false,
  services: ["Freight brokerage", "Dispatch"],
  location: "Dallas, TX",
  keyPhrases: [],
  pageCount: 8,
  summary: "Acme Freight is a logistics business based in Dallas, TX.",
};

const signature = "Best,\nAlex Carter\nGrowth Consultant | Syncore Tech\nsyncoretech.com";

const ctx: EmailContext = {
  profile,
  siteContent: "Homepage: reliable freight brokerage across the US.",
  serviceToOffer: "Google Ads and Local SEO",
  gapHook: "We couldn't find a Google Ads tag on their site.",
  signature,
  market: "Texas",
};

describe("expectedServiceTerms", () => {
  it("extracts the service keywords the email must name", () => {
    expect(expectedServiceTerms("Google Ads and Local SEO")).toContain("google ads");
    expect(expectedServiceTerms("a higher-converting website")).toContain("website");
  });
});

describe("buildTouchPrompt", () => {
  const p1 = buildTouchPrompt(1, ctx);
  it("frames the sender, offer, facts, hook and signature", () => {
    expect(p1).toMatch(/FROM Syncore/i);
    expect(p1).toContain("Google Ads and Local SEO");
    expect(p1).toContain("Dallas, TX");
    expect(p1).toContain("Google Ads tag"); // the gap hook
    expect(p1).toContain(signature);
    expect(p1).toContain("{{first_name|there}}");
  });
  it("enforces the touch-1 no-link rule", () => {
    expect(p1).toMatch(/NO link or URL/i);
  });
  it("feeds prior problems into a repair attempt", () => {
    const repair = buildTouchPrompt(1, ctx, ["Touch 1 must contain NO link"]);
    expect(repair).toMatch(/PREVIOUS ATTEMPT FAILED/i);
    expect(repair).toContain("Touch 1 must contain NO link");
  });
});

const validTouch1 = `Subject: More customers for Acme Freight
Hi {{first_name|there}},

Are new shipping enquiries coming in steadily, or are there quieter stretches you would like to fill for your Dallas operation? We help logistics companies like yours reach more shippers with Google Ads so more of them get in touch.

Are you running any ads to bring in new business right now?

Best,
Alex Carter
Growth Consultant | Syncore Tech
syncoretech.com`;

describe("validateTouch", () => {
  it("passes a well-formed touch 1", () => {
    expect(validateTouch(1, validTouch1, ctx).ok).toBe(true);
  });
  it("flags a link in touch 1 (ignoring the signature domain)", () => {
    const withLink = validTouch1.replace("right now?", "right now? See https://example.com");
    const v = validateTouch(1, withLink, ctx);
    expect(v.ok).toBe(false);
    expect(v.problems.join(" ")).toMatch(/NO link/i);
  });
  it("flags a missing signature", () => {
    const noSig = validTouch1.replace(/Best,[\s\S]*$/, "Thanks.");
    const v = validateTouch(1, noSig, ctx);
    expect(v.problems.join(" ")).toMatch(/signature/i);
  });
  it("flags an email that does not name the offer", () => {
    const noOffer = validTouch1.replace("with Google Ads", "with clever tricks");
    const v = validateTouch(1, noOffer, ctx);
    expect(v.problems.join(" ")).toMatch(/name the offer/i);
  });
  it("flags a role-inverted (reply-style) touch 1", () => {
    const reply = validTouch1.replace("Are new shipping enquiries", "Thank you for reaching out. Are new shipping enquiries");
    const v = validateTouch(1, reply, ctx);
    expect(v.problems.join(" ")).toMatch(/INITIATE contact/i);
  });
  it("flags a too-short email", () => {
    const short = `Subject: hi\nHi {{first_name|there}}, Google Ads.\n${signature}`;
    expect(validateTouch(1, short, ctx).problems.join(" ")).toMatch(/too short/i);
  });
  it("flags a subject that duplicates an earlier touch (case-insensitive)", () => {
    const t2 = validTouch1.replace("More customers for Acme Freight", "Grow Acme Freight");
    const v = validateTouch(2, t2, ctx, ["grow acme freight"]);
    expect(v.problems.join(" ")).toMatch(/duplicates an earlier touch/i);
  });
  it("passes a distinct subject on a later touch", () => {
    const t2 = validTouch1.replace("More customers for Acme Freight", "Following up on your ads");
    expect(validateTouch(2, t2, ctx, ["More customers for Acme Freight"]).ok).toBe(true);
  });
});

describe("extractSubject", () => {
  it("pulls the subject line, or '' when absent", () => {
    expect(extractSubject("Subject: Hello there\nBody")).toBe("Hello there");
    expect(extractSubject("no subject here")).toBe("");
  });
});

describe("cleanTouchOutput", () => {
  it("strips code fences and a leading Touch header", () => {
    expect(cleanTouchOutput("```\nhello\n```")).toBe("hello");
    expect(cleanTouchOutput("### Touch 1\n\nSubject: hi")).toBe("Subject: hi");
  });
});

describe("assembleSequence", () => {
  it("labels each touch and separates them", () => {
    const out = assembleSequence(["a", "b", "c"]);
    expect(out).toContain("### Touch 1");
    expect(out).toContain("### Touch 3");
    expect(out.split("---")).toHaveLength(3);
  });
});
