import { parseRunRequest, runResearchProject } from "@/lib/researchRunner";

// child_process requires the Node.js runtime; never cached.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Streaming variant of /api/research/run. Emits Server-Sent Events:
 *   { type: "folder", folder }      — once, when the project folder is created
 *   { type: "step", result }        — as each channel command finishes
 *   { type: "done", ...payload }    — final results + prompts + files
 *   { type: "error", error }        — on failure
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { success: false, error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const parsed = parseRunRequest(body);
  if (!parsed.ok) {
    return Response.json(
      { success: false, error: parsed.error, details: parsed.details },
      { status: parsed.status },
    );
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: unknown) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
        } catch {
          // client disconnected — the run still completes server-side
        }
      };
      try {
        const payload = await runResearchProject(parsed.input, (event) => send(event));
        send({ type: "done", success: true, ...payload });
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
