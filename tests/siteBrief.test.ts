import { describe, it, expect } from "vitest";
import {
  parseSitemap,
  extractLinksFromMarkdown,
  isCrawlablePageUrl,
  prioritizePages,
  cleanJinaContent,
  dedupeBoilerplate,
  buildConsolidatedFile,
  buildEmailSequencePrompt,
} from "@/lib/siteBrief";

describe("isCrawlablePageUrl", () => {
  it("accepts http(s) pages on the same host", () => {
    expect(isCrawlablePageUrl("https://acme.com/about", "acme.com")).toBe(true);
    expect(isCrawlablePageUrl("https://www.acme.com/services", "acme.com")).toBe(true);
  });
  it("rejects other hosts, assets, and non-http", () => {
    expect(isCrawlablePageUrl("https://other.com/x", "acme.com")).toBe(false);
    expect(isCrawlablePageUrl("https://acme.com/logo.png", "acme.com")).toBe(false);
    expect(isCrawlablePageUrl("mailto:hi@acme.com", "acme.com")).toBe(false);
  });
});

describe("parseSitemap", () => {
  it("extracts page URLs from a urlset", () => {
    const xml = `<?xml version="1.0"?><urlset>
      <url><loc>https://acme.com/</loc></url>
      <url><loc>https://acme.com/about</loc></url>
      <url><loc>https://acme.com/logo.png</loc></url>
      <url><loc>https://evil.com/x</loc></url>
    </urlset>`;
    const { pages, sitemaps } = parseSitemap(xml, "acme.com");
    expect(pages).toEqual(["https://acme.com/", "https://acme.com/about"]);
    expect(sitemaps).toEqual([]);
  });

  it("collects nested sitemaps from a sitemap index", () => {
    const xml = `<?xml version="1.0"?><sitemapindex>
      <sitemap><loc>https://acme.com/sitemap-1.xml</loc></sitemap>
      <sitemap><loc>https://acme.com/sitemap-2.xml</loc></sitemap>
    </sitemapindex>`;
    const { pages, sitemaps } = parseSitemap(xml, "acme.com");
    expect(pages).toEqual([]);
    expect(sitemaps).toEqual([
      "https://acme.com/sitemap-1.xml",
      "https://acme.com/sitemap-2.xml",
    ]);
  });
});

describe("extractLinksFromMarkdown", () => {
  it("pulls same-host links from markdown and hrefs, filtering assets/other hosts", () => {
    const md = `
      [About](https://acme.com/about) and [Pricing](https://acme.com/pricing)
      <a href="https://acme.com/contact">contact</a>
      [External](https://twitter.com/acme) [Logo](https://acme.com/logo.svg)
    `;
    const links = extractLinksFromMarkdown(md, "acme.com").sort();
    expect(links).toEqual([
      "https://acme.com/about",
      "https://acme.com/contact",
      "https://acme.com/pricing",
    ]);
  });
});

describe("prioritizePages", () => {
  it("puts the homepage first, then priority pages, and caps the count", () => {
    const urls = [
      "https://acme.com/blog/post-1",
      "https://acme.com/about",
      "https://acme.com/pricing",
      "https://acme.com/",
      "https://acme.com/contact",
    ];
    const out = prioritizePages(urls, "https://acme.com", 3);
    expect(out[0]).toBe("https://acme.com");
    expect(out).toHaveLength(3);
    // about + pricing rank above a deep blog post
    expect(out).toContain("https://acme.com/about");
  });
});

describe("cleanJinaContent", () => {
  it("strips the Jina Title/URL/Markdown Content preamble", () => {
    const raw = `Title: Acme — Home
URL Source: https://acme.com/
Markdown Content:
We build dump trucks for Texas contractors.`;
    expect(cleanJinaContent(raw)).toBe("We build dump trucks for Texas contractors.");
  });
  it("returns tidy content unchanged when no preamble is present", () => {
    expect(cleanJinaContent("Just some text.\n\n\n\nMore.")).toBe("Just some text.\n\nMore.");
  });
});

describe("dedupeBoilerplate", () => {
  it("removes lines repeated across the majority of pages", () => {
    const nav = "Home About Services Contact — call now";
    const pages = [
      { url: "u1", content: `${nav}\nUnique one about trucks` },
      { url: "u2", content: `${nav}\nUnique two about rentals` },
      { url: "u3", content: `${nav}\nUnique three about pricing` },
    ];
    const out = dedupeBoilerplate(pages);
    expect(out.every((p) => !p.content.includes(nav))).toBe(true);
    expect(out[0].content).toContain("Unique one about trucks");
  });
  it("leaves small crawls (<3 pages) untouched", () => {
    const pages = [
      { url: "u1", content: "shared line here\nA" },
      { url: "u2", content: "shared line here\nB" },
    ];
    expect(dedupeBoilerplate(pages)).toEqual(pages);
  });
});

describe("buildConsolidatedFile", () => {
  it("produces one file with a header and a section per page", () => {
    const file = buildConsolidatedFile("Acme", "acme.com", [
      { url: "https://acme.com/", content: "Homepage copy" },
      { url: "https://acme.com/about", content: "About copy" },
    ]);
    expect(file).toContain("# Website content — Acme (acme.com)");
    expect(file).toContain("## /  (https://acme.com/)");
    expect(file).toContain("## /about  (https://acme.com/about)");
    expect(file).toContain("Homepage copy");
  });
});

describe("buildEmailSequencePrompt", () => {
  const signature = "Best,\nAlex Carter\nGrowth Consultant | Syncore Tech\nsyncoretech.com";
  const prompt = buildEmailSequencePrompt(
    "Acme",
    "Homepage: we rent dump trucks in Texas.",
    "Google Ads",
    signature,
    { market: "Texas" },
  );
  it("frames Syncore as the sender (never the prospect) and keeps touch 1 link-free", () => {
    expect(prompt).toContain("syncoretech.com");
    expect(prompt).toMatch(/FROM (you|Syncore|Alex)/);
    expect(prompt).toMatch(/Never write from the prospect|Touch 1 \(no link\)/i);
  });
  it("pins the single service to offer", () => {
    expect(prompt).toContain("Google Ads");
    expect(prompt).toMatch(/offer nothing else|Offer nothing else/i);
  });
  it("embeds the site content to personalize from", () => {
    expect(prompt).toContain("we rent dump trucks in Texas");
  });
  it("injects the signature block", () => {
    expect(prompt).toContain(signature);
  });
  it("uses a mail-merge greeting, never a scraped name", () => {
    expect(prompt).toContain("{{first_name|there}}");
    expect(prompt).toMatch(/NEVER greet with a name/i);
  });
  it("forbids offering the prospect's own trade", () => {
    expect(prompt).toMatch(/never offer to help them run their own business|their trade/i);
  });
});
