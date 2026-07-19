import { describe, it, expect } from "vitest";
import { parsePostMortem } from "@/lib/postMortem";

describe("parsePostMortem", () => {
  it("parses a well-formed post-mortem", () => {
    const raw = JSON.stringify({
      campaignId: "camp_123",
      campaignName: "Dump Truck Rentals — TX",
      niche: "Dump Truck Rentals",
      geography: "Texas",
      consoleProjectId: "dump-truck-rentals-20260701-090000",
      decision: "SCALE",
      outcome: "2 meetings booked at $42/meeting",
      metrics: { companies: 300, verified: 150, meetings: 2, costPerMeetingUsd: 42 },
      whatWorked: ["Mobile quote angle", "Local proof"],
      whatDidntWork: ["Generic subject lines"],
      nextNiche: "Paving contractors",
      recommendations: ["Reuse the mobile-quote angle"],
      generatedAt: "2026-07-15T00:00:00Z",
    });
    const res = parsePostMortem(raw);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.niche).toBe("Dump Truck Rentals");
      expect(res.data.decision).toBe("SCALE");
      expect(res.data.metrics).toEqual({
        companies: "300",
        verified: "150",
        meetings: "2",
        costPerMeetingUsd: "42",
      });
      expect(res.data.whatWorked).toEqual(["Mobile quote angle", "Local proof"]);
    }
  });

  it("flags invalid JSON without throwing", () => {
    const res = parsePostMortem("{ not valid json");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toMatch(/Invalid JSON/);
  });

  it("flags a JSON array (not an object)", () => {
    const res = parsePostMortem("[1,2,3]");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toMatch(/object/i);
  });

  it("flags an object with no recognized post-mortem fields", () => {
    const res = parsePostMortem(JSON.stringify({ hello: "world", foo: 1 }));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toMatch(/[Uu]nrecognized/);
  });

  it("tolerates a partial post-mortem (only some fields present)", () => {
    const res = parsePostMortem(JSON.stringify({ niche: "Tattoo artists", decision: "STOP" }));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.niche).toBe("Tattoo artists");
      expect(res.data.decision).toBe("STOP");
      expect(res.data.metrics).toBeUndefined();
      expect(res.data.whatWorked).toBeUndefined();
    }
  });

  it("coerces non-string scalars and drops empty arrays", () => {
    const res = parsePostMortem(
      JSON.stringify({ niche: "X", metrics: { count: 5 }, whatWorked: [], recommendations: ["", "  "] }),
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.metrics).toEqual({ count: "5" });
      expect(res.data.whatWorked).toBeUndefined();
      expect(res.data.recommendations).toBeUndefined();
    }
  });
});
