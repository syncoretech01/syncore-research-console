import { describe, it, expect } from "vitest";
import { detectTechStack, detectAdSignals, parsePageSpeedScore } from "@/lib/siteSignals";

describe("detectTechStack", () => {
  it("fingerprints WordPress", () => {
    expect(detectTechStack('<link href="/wp-content/themes/x/style.css">')).toContain("WordPress");
  });
  it("fingerprints Shopify and Wix", () => {
    expect(detectTechStack("cdn.shopify.com/s/files")).toContain("Shopify");
    expect(detectTechStack("static.wixstatic.com/media")).toContain("Wix");
  });
  it("returns [] for an unrecognized stack", () => {
    expect(detectTechStack("<html><body>hi</body></html>")).toEqual([]);
  });
});

describe("detectAdSignals", () => {
  it("detects Google Ads + Meta Pixel as ad platforms", () => {
    const html = `
      gtag('config', 'AW-123456789');
      <script>fbq('init', '123');</script>
      <script src="https://connect.facebook.net/en_US/fbevents.js"></script>`;
    const s = detectAdSignals(html);
    expect(s.adPlatforms).toContain("Google Ads");
    expect(s.adPlatforms).toContain("Meta Pixel");
  });
  it("separates analytics from ad platforms", () => {
    const html = `<script src="https://www.googletagmanager.com/gtag/js?id=G-ABCDE12345"></script>`;
    const s = detectAdSignals(html);
    expect(s.analytics).toContain("Google Analytics");
    expect(s.adPlatforms).toEqual([]);
  });
  it("finds no ad platforms on a plain site", () => {
    expect(detectAdSignals("<html>just content</html>").adPlatforms).toEqual([]);
  });
});

describe("parsePageSpeedScore", () => {
  it("extracts and scales the performance score", () => {
    const json = JSON.stringify({
      lighthouseResult: { categories: { performance: { score: 0.34 } } },
    });
    expect(parsePageSpeedScore(json)).toBe(34);
  });
  it("returns null for malformed or missing data", () => {
    expect(parsePageSpeedScore("not json")).toBeNull();
    expect(parsePageSpeedScore("{}")).toBeNull();
  });
});
