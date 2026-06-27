/**
 * Convert the `.vtt` subtitle files that yt-dlp writes into the `raw` folder
 * into clean `.txt` transcripts in the `clean` folder.
 */
import { promises as fs } from "node:fs";
import path from "node:path";

export interface TranscriptResult {
  /** Source `.vtt` filename. */
  source: string;
  /** Generated `.txt` filename. */
  output: string;
  /** Number of non-empty lines written. */
  lines: number;
  /** Character count of the cleaned transcript. */
  chars: number;
}

/** Decode the small set of HTML entities that appear in VTT cues. */
function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
}

/**
 * Turn raw VTT content into plain transcript text.
 *
 * Removes: the WEBVTT header, `Kind:` / `Language:` / `NOTE` metadata, cue
 * timing lines (`-->`), numeric cue indexes, inline timestamp/`<c>` tags, and
 * blank lines. Collapses consecutive duplicate lines — the common artifact of
 * auto-generated "rolling" captions — which is the safe, simple case.
 */
export function vttToText(vtt: string): string {
  const out: string[] = [];

  for (const original of vtt.split(/\r?\n/)) {
    let line = original;
    if (!line.trim()) continue;
    if (/^WEBVTT/.test(line)) continue;
    if (/^Kind:/i.test(line)) continue;
    if (/^Language:/i.test(line)) continue;
    if (/^NOTE\b/.test(line)) continue;
    if (line.includes("-->")) continue; // cue timing (and its position settings)
    if (/^\d+$/.test(line.trim())) continue; // numeric cue index

    // Strip inline timestamps like <00:00:01.000> and cue tags like <c> </c>.
    line = line.replace(/<\d{2}:\d{2}:\d{2}\.\d{3}>/g, "");
    line = line.replace(/<\/?c[^>]*>/g, "");
    line = line.replace(/<[^>]+>/g, "");
    line = decodeEntities(line).trim();

    if (!line) continue;
    if (out.length > 0 && out[out.length - 1] === line) continue; // consecutive dup

    out.push(line);
  }

  return out.length > 0 ? `${out.join("\n")}\n` : "";
}

/**
 * Read every `.vtt` in `rawFolder`, write a cleaned `.txt` for each into
 * `cleanFolder`, and return a summary. Returns an empty array if the raw folder
 * has no subtitle files.
 */
export async function cleanYoutubeTranscripts(
  rawFolder: string,
  cleanFolder: string,
): Promise<TranscriptResult[]> {
  let entries: string[];
  try {
    entries = await fs.readdir(rawFolder);
  } catch {
    return [];
  }

  const vttFiles = entries.filter((file) => file.toLowerCase().endsWith(".vtt"));
  if (vttFiles.length === 0) return [];

  await fs.mkdir(cleanFolder, { recursive: true });

  const results: TranscriptResult[] = [];
  for (const file of vttFiles) {
    let content: string;
    try {
      content = await fs.readFile(path.join(rawFolder, file), "utf8");
    } catch {
      continue;
    }

    const text = vttToText(content);
    // Keep any language suffix (e.g. yt-<id>.en.vtt -> yt-<id>.en.txt) so the
    // en-orig and en tracks of the same video do not overwrite each other.
    const output = file.replace(/\.vtt$/i, ".txt");
    await fs.writeFile(path.join(cleanFolder, output), text, "utf8");

    results.push({
      source: file,
      output,
      lines: text ? text.split("\n").filter(Boolean).length : 0,
      chars: text.length,
    });
  }

  return results;
}
