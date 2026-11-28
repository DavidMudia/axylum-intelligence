import { getIngestionStatus } from "@backend/market-data/store";
import { getIngestionFreshness } from "@backend/market-data/freshness";
import { isResponse, marketSymbol } from "./request";

const DEFAULT_STALE_AFTER_MS = 15_000;

export async function GET(request: Request) {
  const symbol = marketSymbol(new URL(request.url).searchParams);
  if (isResponse(symbol)) return symbol;

  const status = await getIngestionStatus(symbol);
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
    });
  }

  const staleAfterMs = Number(process.env.MARKET_STALE_AFTER_MS ?? DEFAULT_STALE_AFTER_MS);
  return Response.json({ ...status, ...getIngestionFreshness(status, staleAfterMs) });
}
