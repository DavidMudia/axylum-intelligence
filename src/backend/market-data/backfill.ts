import type { MarketCandle, MarketDataProvider } from "./types";

const MAX_BACKFILL_DAYS = 30;
const DAY_MS = 86_400_000;

export function getCandleBackfillStart(
  latestOpenTime: Date | null,
  now: Date,
  firstMissingOpenTime: Date | null = null,
): Date {
  const earliest = new Date(now.getTime() - MAX_BACKFILL_DAYS * DAY_MS);
  const firstGap = firstMissingOpenTime && (!latestOpenTime || firstMissingOpenTime <= latestOpenTime)
    ? firstMissingOpenTime
    : null;
  const target = firstGap ?? latestOpenTime;
  if (!target || target < earliest) return earliest;
  return target;
}

export async function backfillStoredCandles(
  provider: Pick<MarketDataProvider, "fetchHistoricalCandles">,
  symbol: string,
  latestOpenTime: Date | null,
  now: Date,
  persist: (candles: MarketCandle[]) => Promise<void>,
  firstMissingOpenTime: Date | null = null,
) {
  const from = getCandleBackfillStart(latestOpenTime, now, firstMissingOpenTime);
  const candles = await provider.fetchHistoricalCandles(symbol, "1m", from, now, AbortSignal.timeout(25_000));
  await persist(candles);
  return {
    candleCount: candles.length,
    fromTime: from.toISOString(),
    toTime: now.toISOString(),
    latestCandleOpenTime: candles[candles.length - 1]?.openTime.toISOString() ?? null,
  };
}
