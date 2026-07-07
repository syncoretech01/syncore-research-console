import { describe, it, expect } from "vitest";
import { extractStdout, tidyText, extractForPack } from "@/lib/extractors";

const SAMPLE = [
  "# === Syncore command execution ===",
  "# resolved command: curl.exe",
  "# exit code: 0",
  "# ==================================",
  "",
  "# ----- STDOUT -----",
  "real output line 1",
  "real output line 2",
  "",
  "# ----- STDERR -----",
  "  % Total    % Received",
  "curl progress noise",
  "",
].join("\n");

describe("extractStdout", () => {
  it("returns only the STDOUT body, dropping header and stderr", () => {
    expect(extractStdout(SAMPLE)).toBe("real output line 1\nreal output line 2");
  });
  it("returns content unchanged when no markers are present", () => {
    expect(extractStdout("plain transcript text")).toBe("plain transcript text");
  });
  it("handles STDOUT with no trailing STDERR section", () => {
    const input = "# ----- STDOUT -----\nbody only\n";
    expect(extractStdout(input)).toBe("body only");
  });
});

describe("tidyText", () => {
  it("collapses 3+ blank lines to a single blank line", () => {
    expect(tidyText("a\n\n\n\nb")).toBe("a\n\nb");
  });
  it("trims trailing whitespace per line", () => {
    expect(tidyText("a   \nb\t")).toBe("a\nb");
  });
});

describe("extractForPack", () => {
  it("extracts STDOUT and tidies it in one step", () => {
    expect(extractForPack(SAMPLE)).toBe("real output line 1\nreal output line 2");
  });
});
