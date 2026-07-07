import { describe, it, expect } from "vitest";
import { slugify, sanitizeFilename, timestamp } from "@/lib/fileUtils";

describe("slugify", () => {
  it("lowercases and hyphenates", () => {
    expect(slugify("Dubai Dental Clinics")).toBe("dubai-dental-clinics");
  });
  it("strips punctuation and trailing hyphens", () => {
    expect(slugify("Auto Detailing!! (USA)")).toBe("auto-detailing-usa");
  });
  it("collapses runs of separators", () => {
    expect(slugify("a   ---   b")).toBe("a-b");
  });
  it("caps length at 60 chars", () => {
    expect(slugify("x".repeat(100)).length).toBe(60);
  });
  it("falls back to 'project' when empty after cleaning", () => {
    expect(slugify("")).toBe("project");
    expect(slugify("***")).toBe("project");
  });
});

describe("sanitizeFilename", () => {
  it("replaces Windows-illegal characters with underscores", () => {
    expect(sanitizeFilename('a:b/c\\d|e?f*g"h<i>j')).toBe("a_b_c_d_e_f_g_h_i_j");
  });
  it("replaces control characters", () => {
    const input = `a${String.fromCharCode(1)}b${String.fromCharCode(31)}c`;
    expect(sanitizeFilename(input)).toBe("a_b_c");
  });
  it("preserves spaces and hyphens (both legal in Windows filenames)", () => {
    expect(sanitizeFilename("my file-name")).toBe("my file-name");
  });
  it("strips trailing dots and spaces", () => {
    expect(sanitizeFilename("report.txt")).toBe("report.txt");
    expect(sanitizeFilename("name.  ")).toBe("name");
  });
  it("falls back to 'file' when empty", () => {
    expect(sanitizeFilename("")).toBe("file");
  });
});

describe("timestamp", () => {
  it("formats a date as YYYYMMDD-HHMMSS with zero padding", () => {
    // Month is 0-indexed: 5 => June.
    expect(timestamp(new Date(2026, 5, 8, 9, 3, 5))).toBe("20260608-090305");
  });
});
