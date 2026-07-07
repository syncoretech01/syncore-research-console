import { describe, it, expect } from "vitest";
import { normalizeProspectDomain, buildProspectRequest } from "@/lib/prospectMode";

describe("normalizeProspectDomain", () => {
  it("strips scheme, www, path and lowercases", () => {
    expect(normalizeProspectDomain("https://www.Example.com/about?x=1")).toEqual({
      host: "example.com",
      baseUrl: "https://example.com",
      brand: "example",
    });
  });

  it("accepts a bare domain and multi-label hosts", () => {
    expect(normalizeProspectDomain("foo.bar.co.uk")).toEqual({
      host: "foo.bar.co.uk",
      baseUrl: "https://foo.bar.co.uk",
      brand: "foo",
    });
  });

  it("rejects non-domains", () => {
    expect(normalizeProspectDomain("not a domain")).toBeNull();
    expect(normalizeProspectDomain("localhost")).toBeNull();
    expect(normalizeProspectDomain("")).toBeNull();
  });
});

describe("buildProspectRequest", () => {
  it("returns null for an invalid domain", () => {
    expect(buildProspectRequest("nope nope")).toBeNull();
  });

  it("builds a multi-channel run request from a domain", () => {
    const req = buildProspectRequest("example.com") as Record<string, unknown>;
    expect(req).not.toBeNull();
    expect(req.projectName).toBe("Prospect: example.com");
    expect(req.channels).toEqual(["webpage", "exa", "reddit", "twitter"]);
    expect((req.webpageUrls as string[]).length).toBe(5);
    expect(req.exaQueries).toEqual(
      expect.arrayContaining(["example.com company news", "example.com competitors"]),
    );
  });
});
