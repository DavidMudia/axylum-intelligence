import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_STRATEGIES } from "./strategies";
import { configureStrategyRules } from "./strategy-configuration";

const emaStrategy = DEFAULT_STRATEGIES.find(({ slug }) => slug === "ema-trend");
const reversalStrategy = DEFAULT_STRATEGIES.find(({ slug }) => slug === "rsi-reversal");

test("EMA Trend Confirmation accepts and persists only its five configurable rules", () => {
  assert.ok(emaStrategy);
  const submitted = {
    rsiMin: 42,
    rsiMax: 66,
    stopAtr: 1.6,
    targetAtr: 3.2,
    volumeRatioMin: 0.9,
  };
  const result = configureStrategyRules("ema-trend", emaStrategy.rules, submitted, 2);

  assert.deepEqual(result, { rules: { ...emaStrategy.rules, ...submitted } });
  assert.deepEqual(Object.keys(submitted).sort(), [
    "rsiMax", "rsiMin", "stopAtr", "targetAtr", "volumeRatioMin",
  ]);
});

test("EMA Trend Confirmation rejects immutable, unknown, nonnumeric, and out-of-range rules", () => {
  assert.ok(emaStrategy);
  for (const invalid of [
    { type: "ema-trend" },
    { fast: 10 },
    { rsiMin: "42" },
    { volumeRatioMin: 5.1 },
  ]) {
    assert.ok("error" in configureStrategyRules("ema-trend", emaStrategy.rules, invalid, 2));
  }
});

test("RSI Support Reversal accepts its own configurable rules", () => {
  assert.ok(reversalStrategy);
  const submitted = {
    rsiEntry: 28,
    rsiExit: 70,
    supportDistancePct: 0.8,
    stopAtr: 1.4,
    targetAtr: 2.8,
  };
  const result = configureStrategyRules("rsi-reversal", reversalStrategy.rules, submitted, 2);

  assert.deepEqual(result, { rules: { ...reversalStrategy.rules, ...submitted } });
});

test("RSI Support Reversal rejects EMA-specific and invalid RSI rules", () => {
  assert.ok(reversalStrategy);
  assert.ok("error" in configureStrategyRules("rsi-reversal", reversalStrategy.rules, { rsiMax: 65 }, 2));
  assert.ok("error" in configureStrategyRules("rsi-reversal", reversalStrategy.rules, { rsiEntry: 41 }, 2));
});
