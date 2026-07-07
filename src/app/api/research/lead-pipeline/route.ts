import { runLeadPipeline, type LeadPipelineInput } from "@/lib/leadPipeline";

// child_process + many sequential runs require the Node.js runtime; never cached.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Discovery + N prospect briefs can take a long time.
export const maxDuration = 800;

/**
 * Lead Pipeline (SSE): discover businesses in a niche, extract domains, skip
 * already-prospected ones, and auto-build a cold-email brief for each new domain.
 * Emits: { type: "stage" | "discovered" | "prospect-start" | "prospect-done" | "done" | "error" }
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ success: false, error: "Body must be valid JSON." }, { status: 400 });
  }

  const b = (body ?? {}) as Record<string, unknown>;
  const niche = typeof b.niche === "string" ? b.niche.trim() : "";
  if (!niche) {
    return Response.json({ success: false, error: "A niche / topic is required." }, { status: 400 });
  }
  const input: LeadPipelineInput = {
    niche,
    market: typeof b.market === "string" ? b.market.trim() : "",
    service: typeof b.service === "string" ? b.service.trim() : "",
    maxProspects: Number(b.maxProspects) || 5,
    extraExaQueries: Array.isArray(b.extraExaQueries)
      ? (b.extraExaQueries as unknown[]).filter((x): x is string => typeof x === "string")
      : undefined,
  };

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: unknown) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
        } catch {
          // client disconnected — the pipeline still completes server-side
        }
      };
      try {
        await runLeadPipeline(input, (event) => send(event));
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
