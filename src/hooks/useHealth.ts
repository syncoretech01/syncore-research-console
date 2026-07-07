/**
 * Shared tool-health hook. Fetches `/api/health/tools` once and caches it at the
 * module level so many components (channel cards, the run bar, the setup wizard)
 * can show tool status without each firing its own request.
 *
 * Exposes the raw health, a `loading` flag, a `refresh()` (e.g. the wizard's
 * "Test again"), and `toolStatus(name)` for a single tool. Components map a
 * channel/card to its tool via `CHANNEL_TOOL` (see `labels.ts`) before calling.
 */
import { useCallback, useEffect, useState } from "react";
import type { HealthResponse, ToolStatus } from "@/lib/apiTypes";

let cache: HealthResponse | null = null;
let inflight: Promise<HealthResponse> | null = null;
const subscribers = new Set<(h: HealthResponse) => void>();

async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch("/api/health/tools");
  const data = (await res.json()) as HealthResponse;
  cache = data;
  subscribers.forEach((fn) => fn(data));
  return data;
}

export interface UseHealth {
  health: HealthResponse | null;
  loading: boolean;
  refresh: () => Promise<HealthResponse>;
  toolStatus: (name: string) => ToolStatus | undefined;
}

export function useHealth(): UseHealth {
  // Seed from cache so components mounting after the first fetch render instantly.
  const [health, setHealth] = useState<HealthResponse | null>(cache);

  useEffect(() => {
    subscribers.add(setHealth);
    if (!cache && !inflight) {
      inflight = fetchHealth().finally(() => {
        inflight = null;
      });
    }
    return () => {
      subscribers.delete(setHealth);
    };
  }, []);

  const refresh = useCallback(() => {
    inflight = fetchHealth().finally(() => {
      inflight = null;
    });
    return inflight;
  }, []);

  const toolStatus = useCallback(
    (name: string): ToolStatus | undefined => health?.tools?.[name],
    [health],
  );

  return { health, loading: health === null, refresh, toolStatus };
}
