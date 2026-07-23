import { describe, it, expect } from "vitest";
import { extractBusinessProfile } from "@/lib/businessProfile";

describe("extractBusinessProfile", () => {
  it("detects a local construction business, its services and location", () => {
    const pages = [
      {
        url: "https://acmepaving.com/",
        content: `# Acme Paving
We are a family owned paving and asphalt contractor serving Dallas, TX.
Call us for a free estimate.

## Our Services
- Asphalt paving
- Driveway sealcoating
- Parking lot striping`,
      },
    ];
    const p = extractBusinessProfile("Acme Paving", "acmepaving.com", pages);
    expect(p.industryKey).toBe("construction");
    expect(p.industry).toMatch(/Construction/);
    expect(p.isLocal).toBe(true);
    expect(p.location).toBe("Dallas, TX");
    expect(p.services).toEqual([
      "Asphalt paving",
      "Driveway sealcoating",
      "Parking lot striping",
    ]);
    expect(p.hasBookingOrQuote).toBe(true);
    expect(p.summary).toMatch(/Acme Paving is a construction/i);
  });

  it("detects an online store", () => {
    const pages = [
      { url: "https://shop.example.com/", content: "Add to cart and checkout. Free shipping on all orders." },
      { url: "https://shop.example.com/products", content: "Browse products. Shop now." },
    ];
    const p = extractBusinessProfile("Example", "shop.example.com", pages);
    expect(p.hasOnlineStore).toBe(true);
  });

  it("detects a blog from a URL", () => {
    const pages = [
      { url: "https://x.com/", content: "Welcome." },
      { url: "https://x.com/blog", content: "Our latest thoughts." },
    ];
    const p = extractBusinessProfile("X", "x.com", pages);
    expect(p.hasBlog).toBe(true);
  });

  it("detects logistics and does not misfire local/store on a thin page", () => {
    const pages = [
      {
        url: "https://nh.com/",
        content: "Nighthawk Logistics provides freight brokerage and dispatch services across all major modes.",
      },
    ];
    const p = extractBusinessProfile("Nighthawk", "nh.com", pages);
    expect(p.industryKey).toBe("logistics");
    expect(p.hasOnlineStore).toBe(false);
  });

  it("returns empty industry and a graceful summary when nothing matches", () => {
    const p = extractBusinessProfile("Mystery Co", "mystery.co", [
      { url: "https://mystery.co/", content: "Hello world. We do things." },
    ]);
    expect(p.industryKey).toBe("");
    expect(p.industry).toBe("");
    expect(p.summary).toBe("Mystery Co is a business.");
    expect(p.pageCount).toBe(1);
  });
});
