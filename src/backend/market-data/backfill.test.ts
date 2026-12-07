import assert from "node:assert/strict";
import test from "node:test";
import { backfillStoredCandles, getCandleBackfillStart } from "./backfill";
import type { MarketCandle } from "./types";

const now = new Date("2026-12-07T15:00:00.000Z");

test("manual backfill starts at the latest stored candle, preserving it for a safe upsert", () => {
  const latest = new Date("2026-12-07T14:59:00.000Z");
  assert.equal(getCandleBackfillStart(latest, now).getTime(), latest.getTime());
});

test("manual backfill repairs the first detected gap before updating the newest candle", () => {
  const latest = new Date("2026-12-07T14:59:00.000Z");
  const gap = new Date("2026-12-07T13:22:00.000Z");
  assert.equal(getCandleBackfillStart(latest, now, gap).getTime(), gap.getTime());
});

test("manual backfill bounds a missing-history request to 30 days", () => {
  assert.equal(
    getCandleBackfillStart(new Date("2026-10-01T00:00:00.000Z"), now).toISOString(),
    "2026-11-07T15:00:00.000Z",
  );
  assert.equal(getCandleBackfillStart(null, now).toISOString(), "2026-11-07T15:00:00.000Z");
});

test("manual backfill persists the returned candles and reports the stored range", async () => {
  const latest = new Date("2026-12-07T14:59:00.000Z");
  const candle: MarketCandle = {
    symbol: "BTCUSDT",
    interval: "1m",
    openTime: new Date("2026-12-07T14:59:00.000Z"),
    closeTime: new Date("2026-12-07T14:59:59.999Z"),
    eventTime: null,
    open: "90000",
    high: "90100",
    low: "89900",
    close: "90050",
    baseVolume: "1",
    quoteVolume: "90050",
    tradeCount: 10,
    takerBuyBaseVolume: "0.5",
    takerBuyQuoteVolume: "45025",
    isClosed: true,
    receivedAt: now,
  };
  let requestedFrom = new Date(0);
  let persisted: MarketCandle[] = [];
  const result = await backfillStoredCandles(
    {
      fetchHistoricalCandles: async (symbol, interval, from, to) => {
        assert.equal(symbol, "BTCUSDT");
        assert.equal(interval, "1m");
        assert.equal(to.getTime(), now.getTime());
        requestedFrom = from;
        return [candle];
      },
    },
    "BTCUSDT",
    latest,
    now,
    async (candles) => { persisted = candles; },
    new Date("2026-12-07T13:22:00.000Z"),
  );

  assert.equal(requestedFrom.toISOString(), "2026-12-07T13:22:00.000Z");
  assert.deepEqual(persisted, [candle]);
  assert.equal(result.candleCount, 1);
  assert.equal(result.latestCandleOpenTime, candle.openTime.toISOString());
});
