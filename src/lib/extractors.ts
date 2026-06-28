/**
 * Pure helpers that raise the signal-to-noise of saved channel outputs before
 * they go into an AI Source Pack.
 *
 * The saved raw files start with a debug header and end with a STDERR section
 * (e.g. curl progress bars, yt-dlp warnings). For analysis we want just the
 * STDOUT body. These functions are format-agnostic and safe (no lossy parsing).
 */

const STDOUT_MARKER = "# ----- STDOUT -----";
const STDERR_MARKER = "# ----- STDERR -----";

/**
 * Return the STDOUT section of a saved command-output file (dropping the debug
 * header and the STDERR section). Content without the markers (e.g. cleaned
 * transcripts or report markdown) is returned unchanged.
 */
export function extractStdout(content: string): string {
  const start = content.indexOf(STDOUT_MARKER);
  if (start === -1) return content;
  let body = content.slice(start + STDOUT_MARKER.length);
  const end = body.indexOf(STDERR_MARKER);
  if (end !== -1) body = body.slice(0, end);
  return body.replace(/^\n+/, "").replace(/\s+$/, "");
}

/**
 * Trim trailing whitespace per line and collapse runs of 3+ blank lines down to
 * a single blank line. Conservative — never drops content.
 */
export function tidyText(content: string): string {
  const lines = content.split(/\r?\n/).map((line) => line.replace(/[ \t]+$/g, ""));
  const out: string[] = [];
  let blanks = 0;
  for (const line of lines) {
    if (line === "") {
      blanks += 1;
      if (blanks <= 1) out.push("");
    } else {
      blanks = 0;
      out.push(line);
    }
  }
  return out.join("\n").trim();
}

/** Distil a saved file's content for inclusion in a source pack. */
export function extractForPack(content: string): string {
  return tidyText(extractStdout(content));
}
