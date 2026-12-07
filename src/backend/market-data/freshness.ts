export type IngestionStatusLike = {
  state: string;
  lastMessageAt: Date | null;
  lastEventAt: Date | null;
};

const ACTIVE_STATES = new Set(["starting", "backfilling", "connecting", "connected", "streaming", "reconnecting"]);

export function getIngestionFreshness(status: IngestionStatusLike, staleAfterMs: number, now = Date.now()) {
  const ageMs = status.lastMessageAt ? Math.max(0, now - status.lastMessageAt.getTime()) : null;
  const eventLagMs = status.lastEventAt ? Math.max(0, now - status.lastEventAt.getTime()) : null;
  const fresh = ageMs !== null && eventLagMs !== null &&
    Number.isFinite(staleAfterMs) && staleAfterMs > 0 &&
    ageMs <= staleAfterMs && eventLagMs <= staleAfterMs;
  return {
    state: fresh ? status.state : "stale",
    lastKnownState: status.state,
    running: fresh && ACTIVE_STATES.has(status.state),
    fresh,
    ageMs,
    eventLagMs,
    staleAfterMs,
  };
}

export function getCandleFreshness(receivedAt: Date | null, staleAfterMs: number, now = Date.now()) {
  const candleAgeMs = receivedAt ? Math.max(0, now - receivedAt.getTime()) : null;
  const candleFresh = candleAgeMs !== null &&
    Number.isFinite(staleAfterMs) && staleAfterMs > 0 &&
    candleAgeMs <= staleAfterMs;
  return { candleFresh, candleAgeMs };
}
