import { describe, it, expect } from "vitest";
import { metaString, metaStringArray, escapeHtml, stripAnsi } from "@/lib/text";

describe("metaString", () => {
  it("reads a string field, else returns empty string", () => {
    expect(metaString({ a: "hi" }, "a")).toBe("hi");
    expect(metaString({ a: 5 }, "a")).toBe("");
    expect(metaString(null, "a")).toBe("");
  });
});

describe("metaStringArray", () => {
  it("returns only string members of an array field", () => {
    expect(metaStringArray({ t: ["a", 1, "b", null] }, "t")).toEqual(["a", "b"]);
    expect(metaStringArray({ t: "x" }, "t")).toEqual([]);
    expect(metaStringArray(null, "t")).toEqual([]);
  });
});

describe("escapeHtml", () => {
  it("escapes the dangerous HTML characters", () => {
    expect(escapeHtml('<a href="x">&')).toBe("&lt;a href=&quot;x&quot;&gt;&amp;");
  });
});

describe("stripAnsi", () => {
  it("removes ANSI escape sequences and carriage returns", () => {
    const esc = String.fromCharCode(27); // ESC, the start of an ANSI sequence
    expect(stripAnsi(`${esc}[31mred${esc}[0m\r\ndone`)).toBe("red\ndone");
  });
});
