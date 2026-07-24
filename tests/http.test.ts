import { describe, it, expect } from "vitest";
import { readJson } from "@/lib/http";

/** Minimal Response stand-in (we only use .text(), .ok, .status). */
function fakeRes(body: string, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => body,
  } as unknown as Response;
}

describe("readJson", () => {
  it("parses a normal JSON response", async () => {
    const data = await readJson<{ success: boolean }>(fakeRes('{"success":true}'));
    expect(data.success).toBe(true);
  });

  it("gives an actionable error for an HTML error page (the '<!DOCTYPE' case)", async () => {
    const html = '<!DOCTYPE html><html><body>404</body></html>';
    await expect(readJson(fakeRes(html, 404))).rejects.toThrow(/HTTP 404/);
    await expect(readJson(fakeRes(html, 404))).rejects.toThrow(/HTML error page/i);
  });

  it("mentions the status for a non-JSON 500", async () => {
    await expect(readJson(fakeRes("boom", 500))).rejects.toThrow(/HTTP 500/);
  });

  it("errors clearly when a 200 returns non-JSON", async () => {
    await expect(readJson(fakeRes("not json", 200))).rejects.toThrow(/non-JSON/i);
  });
});
