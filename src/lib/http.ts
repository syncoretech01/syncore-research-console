/**
 * Client-side fetch helpers.
 *
 * Every API route in this app answers with JSON, but a route that 404s/500s (or
 * a dev server that is restarting/recompiling) answers with Next's HTML error
 * page instead. Calling `res.json()` on that throws the useless
 * `Unexpected token '<', "<!DOCTYPE "... is not valid JSON`.
 *
 * `readJson` reads the body once and, when it isn't JSON, throws an error that
 * says what actually happened (status + a hint), so the UI can show something
 * actionable. Pure/client-safe — no node imports.
 */

/** Parse a fetch Response as JSON, with a clear error when it isn't JSON. */
export async function readJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    const looksHtml = /^\s*<(!doctype|html)/i.test(text);
    if (!res.ok) {
      throw new Error(
        `Server error (HTTP ${res.status}) — the request returned ${
          looksHtml ? "an HTML error page" : "a non-JSON response"
        } instead of data. If the dev server is restarting, retry in a moment.`,
      );
    }
    throw new Error("The server returned an unexpected (non-JSON) response.");
  }
}
