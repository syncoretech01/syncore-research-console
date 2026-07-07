import { describe, it, expect } from "vitest";
import { vttToText } from "@/lib/youtubeTranscript";

describe("vttToText", () => {
  it("strips headers, timing lines, cue tags and dedups consecutive lines", () => {
    const vtt = [
      "WEBVTT",
      "Kind: captions",
      "Language: en",
      "",
      "00:00:00.000 --> 00:00:02.000",
      "Hello world",
      "",
      "00:00:02.000 --> 00:00:04.000",
      "Hello world",
      "",
      "00:00:04.000 --> 00:00:06.000",
      "<00:00:04.500><c>Second</c> line",
      "",
    ].join("\n");
    expect(vttToText(vtt)).toBe("Hello world\nSecond line\n");
  });

  it("decodes HTML entities and drops numeric cue indexes", () => {
    const vtt = ["1", "00:00:00.000 --> 00:00:01.000", "Tom &amp; Jerry &gt; all", ""].join("\n");
    expect(vttToText(vtt)).toBe("Tom & Jerry > all\n");
  });

  it("returns an empty string when there is no caption text", () => {
    expect(vttToText("WEBVTT\n\n")).toBe("");
  });
});
