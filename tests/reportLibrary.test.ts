import { describe, it, expect } from "vitest";
import { markdownToHtml } from "@/lib/reportLibrary";

describe("markdownToHtml", () => {
  it("renders headings at the right level", () => {
    expect(markdownToHtml("# Title")).toBe("<h1>Title</h1>");
    expect(markdownToHtml("### Sub")).toBe("<h3>Sub</h3>");
  });

  it("renders unordered and ordered lists", () => {
    expect(markdownToHtml("- a\n- b")).toBe("<ul>\n<li>a</li>\n<li>b</li>\n</ul>");
    expect(markdownToHtml("1. a\n2. b")).toBe("<ol>\n<li>a</li>\n<li>b</li>\n</ol>");
  });

  it("renders inline bold and code, and horizontal rules", () => {
    expect(markdownToHtml("**bold**")).toBe("<p><strong>bold</strong></p>");
    expect(markdownToHtml("`code`")).toBe("<p><code>code</code></p>");
    expect(markdownToHtml("---")).toBe("<hr/>");
  });

  it("renders fenced code blocks with escaping", () => {
    expect(markdownToHtml("```\n<x> & y\n```")).toBe("<pre><code>&lt;x&gt; &amp; y</code></pre>");
  });

  it("escapes HTML in paragraphs (no injection)", () => {
    expect(markdownToHtml("<script>alert(1)</script>")).toBe(
      "<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>",
    );
  });

  it("renders markdown links", () => {
    expect(markdownToHtml("see [the guide](docs/USER_GUIDE.md)")).toBe(
      '<p>see <a href="docs/USER_GUIDE.md">the guide</a></p>',
    );
  });

  it("renders GFM tables", () => {
    const md = ["| A | B |", "| --- | --- |", "| 1 | 2 |"].join("\n");
    expect(markdownToHtml(md)).toBe(
      "<table><thead><tr><th>A</th><th>B</th></tr></thead>" +
        "<tbody><tr><td>1</td><td>2</td></tr></tbody></table>",
    );
  });

  it("treats a pipe line without a separator as a paragraph", () => {
    expect(markdownToHtml("| not | a table |")).toBe("<p>| not | a table |</p>");
  });
});
