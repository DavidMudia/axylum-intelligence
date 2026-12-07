import assert from "node:assert/strict";
import test from "node:test";
import { getCandleFreshness, getIngestionFreshness } from "./freshness";

test("collector is only reported running when recent messages and market events exist", () => {
  const now = Date.now();
  const status = {
    state: "streaming",
    lastMessageAt: new Date(now - 5_000),
    lastEventAt: new Date(now - 6_000),
  };
  assert.deepEqual(getIngestionFreshness(status, 15_000, now), {
    state: "streaming",
    lastKnownState: "streaming",
    running: true,
    fresh: true,
    ageMs: 5_000,
    eventLagMs: 6_000,
    staleAfterMs: 15_000,
  });
  assert.deepEqual(getIngestionFreshness({
    ...status,
    lastEventAt: new Date(now - 16_000),
  }, 15_000, now), {
    state: "stale",
    lastKnownState: "streaming",
    running: false,
    fresh: false,
    ageMs: 5_000,
    eventLagMs: 16_000,
    staleAfterMs: 15_000,
  });
});

test("candle freshness follows the persisted candle update timestamp", () => {
  const now = Date.now();
  assert.deepEqual(getCandleFreshness(new Date(now - 5_000), 15_000, now), {
    candleFresh: true,
    candleAgeMs: 5_000,
  });
  assert.deepEqual(getCandleFreshness(new Date(now - 16_000), 15_000, now), {
    candleFresh: false,
    candleAgeMs: 16_000,
  });
  assert.deepEqual(getCandleFreshness(null, 15_000, now), {
    candleFresh: false,
    candleAgeMs: null,
  });
});
