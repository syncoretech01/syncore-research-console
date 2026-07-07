/**
 * Minimal client-side reader for a `text/event-stream` (Server-Sent Events)
 * response produced by our streaming routes. Each `data: {json}\n\n` frame is
 * parsed and handed to `onEvent`. Pure browser fetch/streams — no dependency.
 */
export type SseEvent = Record<string, unknown>;

export async function readSse(res: Response, onEvent: (event: SseEvent) => void): Promise<void> {
  if (!res.body) return;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf("\n\n")) >= 0) {
      const raw = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 2);
      if (!raw.startsWith("data:")) continue;
      try {
        onEvent(JSON.parse(raw.slice(5).trim()) as SseEvent);
      } catch {
        // ignore malformed frame
      }
    }
  }
}
