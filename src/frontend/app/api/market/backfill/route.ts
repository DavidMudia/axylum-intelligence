import { authorizeAdministrator } from "@backend/lib/server/operator-auth";
import { createMarketDataProvider } from "@backend/market-data/provider";
import { backfillStoredCandles, getCandleBackfillStart } from "@backend/market-data/backfill";
import { getEarliestCandleGap, getLatestCandle, getLatestCandleTime, persistMarketDataBatch } from "@backend/market-data/store";
import { withDatabaseConfiguration } from "@/lib/with-database-configuration";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(request: Request) {
  return withDatabaseConfiguration(async () => {
    const unauthorized = await authorizeAdministrator(request, true);
    if (unauthorized) return unauthorized;

    const symbol = (process.env.MARKET_SYMBOL ?? "BTCUSDT").trim().toUpperCase();
    if (!/^[A-Z0-9]{5,20}$/.test(symbol)) {
      return Response.json({ error: "Configured market symbol is invalid" }, { status: 503 });
    }

    try {
      const provider = createMarketDataProvider();
      const latestOpenTime = await getLatestCandleTime(symbol, "1m");
      const now = new Date();
      const firstGap = await getEarliestCandleGap(symbol, "1m", getCandleBackfillStart(null, now));
      const result = await backfillStoredCandles(
        provider,
        symbol,
        latestOpenTime,
        now,
        async (candles) => {
          if (candles.length) {
            await persistMarketDataBatch({ candles, trades: [], orderBookUpdates: [] });
          }
        },
        firstGap,
      );
      const latest = await getLatestCandle(symbol, "1m");

      return Response.json({
        symbol,
        interval: "1m",
        ...result,
        latestPersistedCandleOpenTime: latest?.openTime ?? null,
        note: "One-time REST backfill only; it does not start the continuous market-data worker.",
      }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[market-backfill] ${symbol} 1m candle backfill failed: ${message}`);
      return Response.json({ error: `Candle backfill failed: ${message}` }, { status: 500 });
    }
  });
}
