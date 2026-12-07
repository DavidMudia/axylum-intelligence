import assert from "node:assert/strict";
import test from "node:test";
import { parseCandleTimestamp } from "./timestamp";

test("parses raw SQL timestamp strings as candle dates", () => {
  assert.equal(
    parseCandleTimestamp("2026-11-27 18:45:00+00")?.toISOString(),
    "2026-11-27T18:45:00.000Z",
  );
});

test("preserves Date values and null results", () => {
  const date = new Date("2026-11-27T18:45:00.000Z");
  assert.equal(parseCandleTimestamp(date), date);
  assert.equal(parseCandleTimestamp(null), null);
});

test("rejects malformed database timestamps", () => {
  assert.throws(() => parseCandleTimestamp("invalid"), /invalid candle timestamp/);
});
