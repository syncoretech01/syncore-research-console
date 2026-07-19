import { describe, it, expect } from "vitest";
import {
  validateNicheBrief,
  extractListSection,
  extractFirstLine,
  NICHE_BRIEF_VERSION,
  type NicheBrief,
} from "@/lib/nicheBrief";

function validBrief(overrides: Partial<NicheBrief> = {}): Record<string, unknown> {
  return {
    version: NICHE_BRIEF_VERSION,
    niche: "Dump Truck Rentals",
    geography: "Texas",
    buyerRole: "Owner/operator",
    mainPains: ["Needs more local homeowner/job inquiries"],
    serviceFit: "Meta Ads + landing page + lead tracking",
    recommendedOffer: "Local lead capture system",
    outreachAngles: ["Mobile quote flow", "Missed local inquiries"],
    auditType: "Local lead capture audit",
    priorityScore: 82,
    decision: "TEST",
    recommendedTestSize: 300,
    estimatedCostUsd: 85,
    sources: [],
    consoleProjectId: "dump-truck-rentals-20260717-120000",
    generatedAt: "2026-07-17T00:00:00Z",
    ...overrides,
  };
}

describe("validateNicheBrief", () => {
  it("accepts the canonical §8.1 example", () => {
    const res = validateNicheBrief(validBrief());
    expect(res.ok).toBe(true);
  });

  it("requires a non-empty niche", () => {
    const res = validateNicheBrief(validBrief({ niche: "  " }));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors.join(" ")).toMatch(/niche/);
  });

  it("rejects priorityScore out of 0-100", () => {
    expect(validateNicheBrief(validBrief({ priorityScore: 101 })).ok).toBe(false);
    expect(validateNicheBrief(validBrief({ priorityScore: -1 })).ok).toBe(false);
  });

  it("rejects a non-integer priorityScore", () => {
    expect(validateNicheBrief(validBrief({ priorityScore: 82.5 })).ok).toBe(false);
  });

  it("rejects a decision outside TEST/HOLD/SKIP", () => {
    const res = validateNicheBrief(validBrief({ decision: "MAYBE" as never }));
    expect(res.ok).toBe(false);
  });

  it("rejects a non-positive recommendedTestSize", () => {
    expect(validateNicheBrief(validBrief({ recommendedTestSize: 0 })).ok).toBe(false);
    expect(validateNicheBrief(validBrief({ recommendedTestSize: -5 })).ok).toBe(false);
  });

  it("rejects a negative estimatedCostUsd", () => {
    expect(validateNicheBrief(validBrief({ estimatedCostUsd: -1 })).ok).toBe(false);
  });

  it("rejects a non-ISO generatedAt", () => {
    expect(validateNicheBrief(validBrief({ generatedAt: "07/17/2026" })).ok).toBe(false);
    expect(validateNicheBrief(validBrief({ generatedAt: "not-a-date" })).ok).toBe(false);
  });

  it("rejects a consoleProjectId that is not a valid path segment", () => {
    expect(validateNicheBrief(validBrief({ consoleProjectId: "../escape" })).ok).toBe(false);
    expect(validateNicheBrief(validBrief({ consoleProjectId: "a/b" })).ok).toBe(false);
  });

  it("rejects the wrong version literal", () => {
    expect(validateNicheBrief(validBrief({ version: "2.0" as never })).ok).toBe(false);
  });

  it("keeps arrays present even when empty", () => {
    const res = validateNicheBrief(validBrief({ mainPains: [], outreachAngles: [], sources: [] }));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.brief.mainPains).toEqual([]);
      expect(res.brief.sources).toEqual([]);
    }
  });
});

describe("extractListSection", () => {
  const md = `# Analysis

## Main customer pain points
- Not enough local inquiries
- Slow quote turnaround
* Website not mobile friendly

## Competitor weaknesses
- Weak GBP presence
`;

  it("pulls bullets under a matching heading only", () => {
    const pains = extractListSection(md, /pain/i, 6);
    expect(pains).toEqual([
      "Not enough local inquiries",
      "Slow quote turnaround",
      "Website not mobile friendly",
    ]);
  });

  it("stops at the next heading (no bleed-through)", () => {
    const pains = extractListSection(md, /pain/i, 6);
    expect(pains).not.toContain("Weak GBP presence");
  });

  it("returns [] when the heading is absent (never fabricates)", () => {
    expect(extractListSection(md, /nonexistent-heading/i, 6)).toEqual([]);
  });

  it("respects the cap", () => {
    expect(extractListSection(md, /pain/i, 2)).toHaveLength(2);
  });

  it("handles numbered lists and bold-labelled headings", () => {
    const numbered = `1. **Best offer angle**
1. Local lead capture system
2. Missed-call text-back
`;
    expect(extractFirstLine(numbered, /offer/i)).toBe("Local lead capture system");
  });
});
