import { describe, it, expect } from "vitest";
import { deleteProject } from "@/lib/projectHistory";

// These ids are all rejected by resolveProjectPath BEFORE any filesystem call,
// so the test never touches disk — it just proves the guardrail holds.
describe("deleteProject guardrail", () => {
  it("refuses traversal, separators, drive markers, dot-folders, and empty ids", async () => {
    expect(await deleteProject("..")).toBe(false);
    expect(await deleteProject("../evil")).toBe(false);
    expect(await deleteProject("a/b")).toBe(false);
    expect(await deleteProject("a\\b")).toBe(false);
    expect(await deleteProject(".syncore")).toBe(false);
    expect(await deleteProject("")).toBe(false);
    expect(await deleteProject("C:\\Windows")).toBe(false);
  });
});
