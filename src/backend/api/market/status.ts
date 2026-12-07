import { getIngestionStatus, getLatestCandle } from "@backend/market-data/store";
import { getCandleFreshness, getIngestionFreshness } from "@backend/market-data/freshness";
import { getSessionUser } from "@backend/lib/server/user-auth";
import { isResponse, marketSymbol } from "./request";

const DEFAULT_STALE_AFTER_MS = 15_000;

export async function GET(request: Request) {
  const symbol = marketSymbol(new URL(request.url).searchParams);
  if (isResponse(symbol)) return symbol;

  const [status, latestCandle, user] = await Promise.all([
    getIngestionStatus(symbol),
    getLatestCandle(symbol, "1m"),
    getSessionUser(request),
  ]);
  const staleAfterMs = Number(process.env.MARKET_STALE_AFTER_MS ?? DEFAULT_STALE_AFTER_MS);
  const candleFreshness = getCandleFreshness(latestCandle?.receivedAt ?? null, staleAfterMs);
  const candleStatus = {
    latestCandleOpenTime: latestCandle?.openTime ?? null,
    latestCandleReceivedAt: latestCandle?.receivedAt ?? null,
    ...candleFreshness,
  };
  const canBackfill = user?.role === "admin" || user?.role === "owner";

  if (!status) {
    return Response.json({
      symbol,
      provider: "binance-spot",
      state: "not_started",
      lastKnownState: "not_started",
      running: false,
      fresh: false,
      ageMs: null,
      eventLagMs: null,
      lastMessageAt: null,
      lastEventAt: null,
      ...candleStatus,
      canBackfill,
    }, { headers: { "Cache-Control": "no-store" } });
  }

  return Response.json({
    ...status,
    ...getIngestionFreshness(status, staleAfterMs),
    ...candleStatus,
    canBackfill,
  }, { headers: { "Cache-Control": "no-store" } });
}
