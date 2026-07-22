import { z } from "zod";
import { runProspect, buildProspectRequest } from "@/lib/prospectMode";
import { parseRunRequest } from "@/lib/researchRunner";
import { runAutopilot } from "@/lib/autopilot";
import { runSiteEmailSequence } from "@/lib/siteBrief";

// child_process (+ optional Ollama) require the Node.js runtime; never cached.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 800;

const BatchSchema = z.object({
  domains: z.array(z.string()).min(1, "Provide at least one domain").max(100),
  autopilot: z.boolean().default(false),
  /** When true, each domain runs the full-site crawl → 3-touch email sequence flow. */
  emailSequence: z.boolean().default(false),
  service: z.string().trim().max(40).optional(),
  market: z.string().trim().max(120).optional(),
});

/**
 * Batch prospect mode: process a list of domains one at a time, emitting
 * per-domain Server-Sent Events. With `autopilot: true` each domain runs the
 * full research → analysis → final report chain; otherwise it runs the standard
 * prospect brief (research + source pack). One domain failing never aborts the
 * batch.
 *   { type: "domain-start", index, total, domain }
 *   { type: "domain-done", index, domain, ok, projectId?, folder?, finalReportPath?, error? }
 *   { type: "done", total, succeeded }
 *   { type: "error", error }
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

  const parsed = BatchSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        success: false,
        error: "Invalid request.",
        details: parsed.error.issues.map(
          (issue) => `${issue.path.join(".") || "body"}: ${issue.message}`,
        ),
      },
      { status: 400 },
    );
  }

  // Clean + dedupe the domain list (the per-domain normalizer validates each).
  const domains = Array.from(
    new Set(parsed.data.domains.map((d) => d.trim()).filter(Boolean)),
  );
  const useAutopilot = parsed.data.autopilot;
  const useEmailSequence = parsed.data.emailSequence;
  const sdr = { service: parsed.data.service, market: parsed.data.market };

  if (domains.length === 0) {
    return Response.json(
      { success: false, error: "No usable domains provided." },
      { status: 400 },
    );
  }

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

      let succeeded = 0;
      try {
        for (let i = 0; i < domains.length; i++) {
          const domain = domains[i];
          send({ type: "domain-start", index: i, total: domains.length, domain });
          try {
            if (useEmailSequence) {
              const result = await runSiteEmailSequence(domain, sdr);
              if (!result.ok) {
                send({ type: "domain-done", index: i, domain, ok: false, error: result.error });
                continue;
              }
              succeeded += 1;
              send({
                type: "domain-done",
                index: i,
                domain,
                ok: true,
                projectId: result.projectId,
                folder: result.folder,
                pagesCrawled: result.pagesCrawled,
                emailFileRel: result.emailFileRel,
                emailGenerated: Boolean(result.emailSequence),
                warning: result.emailWarning,
              });
            } else if (useAutopilot) {
              const reqBody = buildProspectRequest(domain, sdr);
              const validated = reqBody ? parseRunRequest(reqBody) : null;
              if (!reqBody || !validated || !validated.ok) {
                send({
                  type: "domain-done",
                  index: i,
                  domain,
                  ok: false,
                  error: "Enter a valid domain, e.g. example.com.",
                });
                continue;
              }
              const result = await runAutopilot(validated.input);
              succeeded += 1;
              send({
                type: "domain-done",
                index: i,
                domain,
                ok: true,
                projectId: result.projectId,
                folder: result.folder,
                finalReportPath: result.finalReportPath,
                analysisSaved: result.analysisSaved,
              });
            } else {
              const result = await runProspect(domain, sdr);
              if (!result.ok) {
                send({ type: "domain-done", index: i, domain, ok: false, error: result.error });
                continue;
              }
              succeeded += 1;
              send({
                type: "domain-done",
                index: i,
                domain,
                ok: true,
                projectId: result.projectId,
                folder: result.folder,
              });
            }
          } catch (err) {
            send({
              type: "domain-done",
              index: i,
              domain,
              ok: false,
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }
        send({ type: "done", total: domains.length, succeeded });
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
