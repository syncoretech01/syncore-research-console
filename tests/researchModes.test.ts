import { describe, it, expect } from "vitest";
import { interpolate, generateChannelInputs } from "@/lib/researchModes";

describe("interpolate", () => {
  it("substitutes <topic> and <market> and collapses whitespace", () => {
    expect(interpolate("<topic> competitors <market>", "dental", "Dubai")).toBe(
      "dental competitors Dubai",
    );
  });
  it("trims when placeholders resolve to empty", () => {
    expect(interpolate("<topic>   <market>", "x", "")).toBe("x");
  });
});

describe("generateChannelInputs", () => {
  it("builds interpolated, deduped queries for a mode", () => {
    const g = generateChannelInputs("niche_validation", {
      topic: "dental",
      market: "Dubai",
      icp: "",
      services: [],
      exclusions: "",
    });
    expect(g.channels).toEqual(expect.arrayContaining(["exa", "reddit", "twitter"]));
    expect(g.exaQueries.length).toBeGreaterThan(0);
    // No duplicate queries.
    expect(new Set(g.exaQueries).size).toBe(g.exaQueries.length);
  });

  it("auto-enables the News channel when the mode supplies news queries", () => {
    const g = generateChannelInputs("niche_validation", {
      topic: "dental",
      market: "Dubai",
      icp: "",
      services: [],
      exclusions: "",
    });
    expect(g.channels).toContain("news");
    expect(g.newsQueries).toContain("dental Dubai");
  });

  it("enables Hacker News for the technical/github mode", () => {
    const g = generateChannelInputs("technical_github_research", {
      topic: "vector db",
      market: "",
      icp: "",
      services: [],
      exclusions: "",
    });
    expect(g.channels).toContain("hackernews");
    expect(g.hackerNewsQueries.length).toBeGreaterThan(0);
  });

  it("turns on GitHub channels when lead-gen/CRM is a service focus", () => {
    const g = generateChannelInputs("custom", {
      topic: "roofing",
      market: "",
      icp: "",
      services: ["lead_gen"],
      exclusions: "",
    });
    expect(g.channels).toEqual(expect.arrayContaining(["github_repos", "github_code"]));
    expect(g.githubRepoQueries.length).toBeGreaterThan(0);
  });

  it("suggests LinkedIn people-search and enables the channel for cold email", () => {
    const g = generateChannelInputs("cold_email_personalization", {
      topic: "dental",
      market: "Dubai",
      icp: "",
      services: [],
      exclusions: "",
    });
    expect(g.channels).toContain("linkedin_people");
    expect(g.linkedinPeopleQueries.length).toBeGreaterThan(0);
    expect(g.linkedinPeopleQueries).toContain("dental founder Dubai");
    // Posts are URL-driven, so only a hint is surfaced (no auto queries).
    expect(g.linkedinPostsHint).toBeTruthy();
  });

  it("adds LinkedIn people-search when lead-gen is a service focus", () => {
    const g = generateChannelInputs("custom", {
      topic: "roofing",
      market: "Texas",
      icp: "",
      services: ["lead_gen"],
      exclusions: "",
    });
    expect(g.channels).toContain("linkedin_people");
    expect(g.linkedinPeopleQueries).toContain("roofing founder owner Texas");
  });

  it("lights up Instagram/Facebook/YouTube-search for the ad teardown mode", () => {
    const g = generateChannelInputs("social_ad_teardown", {
      topic: "skincare",
      market: "UK",
      icp: "",
      services: [],
      exclusions: "",
    });
    expect(g.channels).toEqual(
      expect.arrayContaining(["instagram_search", "facebook_search", "youtube_search"]),
    );
    expect(g.instagramSearchQueries.length).toBeGreaterThan(0);
    expect(g.youtubeSearchQueries).toContain("skincare ad breakdown");
  });

  it("enables social channels for the Organic/Social service focus", () => {
    const g = generateChannelInputs("custom", {
      topic: "gym",
      market: "Dubai",
      icp: "",
      services: ["social"],
      exclusions: "",
    });
    expect(g.channels).toEqual(expect.arrayContaining(["instagram_search", "facebook_search"]));
    expect(g.instagramSearchQueries).toContain("gym Dubai");
  });

  it("enables YouTube search for the Content Marketing service focus", () => {
    const g = generateChannelInputs("custom", {
      topic: "accounting",
      market: "",
      icp: "",
      services: ["content"],
      exclusions: "",
    });
    expect(g.channels).toContain("youtube_search");
    expect(g.youtubeSearchQueries).toContain("accounting tutorial");
  });
});
