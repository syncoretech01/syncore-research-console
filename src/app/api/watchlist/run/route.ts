import { runWatchlist } from "@/lib/watchlist";

// child_process + Ollama require the Node.js runtime; never cached.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// A full batch of Autopilot runs can take a long time.
export const maxDuration = 800;

/**
 * Run every watchlist entry through Autopilot and write a digest. Streams
 * Server-Sent Events:
 *   { type: "entry-start", index, total, label }
 *   { type: "stage" | "folder" | "step", ... }   — per-entry Autopilot progress
 *   { type: "entry-done", index, summary }
 *   { type: "done", digestPath, digestContent, summaries }
 *   { type: "error", error }
 *
 * No request body — the watchlist is read from disk. Callable from the UI or a
 * scheduled task (curl POST).
 */
export async function POST() {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: unknown) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
        } catch {
          // client disconnected — the batch still completes server-side
        }
      };
      try {
        await runWatchlist((event) => send(event));
      } catch (err) {
        send({ type: "error", error: err instanceof Error ? err.message : String(err) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
