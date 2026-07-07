import { describe, it, expect } from "vitest";
import path from "node:path";
import { isValidSegment, resolveProjectPath, isInside } from "@/lib/pathSafety";
import { RESEARCH_ROOT } from "@/lib/fileUtils";

describe("isValidSegment", () => {
  it("accepts a normal folder name", () => {
    expect(isValidSegment("auto-detailing-20260628-120000")).toBe(true);
  });
  it("rejects path traversal and separators", () => {
    expect(isValidSegment("..")).toBe(false);
    expect(isValidSegment("../secret")).toBe(false);
    expect(isValidSegment("a/b")).toBe(false);
    expect(isValidSegment("a\\b")).toBe(false);
    expect(isValidSegment("C:")).toBe(false);
  });
  it("rejects dot-folders and empty input", () => {
    expect(isValidSegment(".syncore")).toBe(false);
    expect(isValidSegment("")).toBe(false);
  });
});

describe("resolveProjectPath", () => {
  it("resolves a valid id to a path inside RESEARCH_ROOT", () => {
    const resolved = resolveProjectPath("my-project");
    expect(resolved).not.toBeNull();
    expect(resolved!.toLowerCase().startsWith(path.resolve(RESEARCH_ROOT).toLowerCase())).toBe(true);
    expect(path.basename(resolved!)).toBe("my-project");
  });
  it("returns null for traversal / invalid ids", () => {
    expect(resolveProjectPath("..")).toBeNull();
    expect(resolveProjectPath("../../Windows")).toBeNull();
    expect(resolveProjectPath("a/b")).toBeNull();
  });
});

describe("isInside", () => {
  it("is true for a contained path and the root itself", () => {
    expect(isInside(RESEARCH_ROOT, path.join(RESEARCH_ROOT, "proj", "raw"))).toBe(true);
    expect(isInside(RESEARCH_ROOT, RESEARCH_ROOT)).toBe(true);
  });
  it("is false for a path outside the root", () => {
    expect(isInside(RESEARCH_ROOT, "C:\\Windows\\System32")).toBe(false);
  });
});
