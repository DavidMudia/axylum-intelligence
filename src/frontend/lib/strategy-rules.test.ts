import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_STRATEGIES } from "@backend/intelligence/strategies";
import { getConfigurableStrategyRules } from "./strategy-rules";

test("EMA Trend Confirmation submits only the five settings shown in its editor", () => {
  const strategy = DEFAULT_STRATEGIES.find(({ slug }) => slug === "ema-trend");
  assert.ok(strategy);

  const rules = getConfigurableStrategyRules("ema-trend", strategy.rules as Record<string, number>);

  assert.deepEqual(rules, {
    rsiMin: 40,
    rsiMax: 68,
    stopAtr: 1.5,
    targetAtr: 3,
    volumeRatioMin: 0.8,
  });
  assert.equal("type" in rules || "fast" in rules || "slow" in rules || "trend" in rules, false);
});

test("RSI Support Reversal submits its own five settings without EMA rules", () => {
  const strategy = DEFAULT_STRATEGIES.find(({ slug }) => slug === "rsi-reversal");
  assert.ok(strategy);

  const rules = getConfigurableStrategyRules("rsi-reversal", strategy.rules as Record<string, number>);

  assert.deepEqual(rules, {
    rsiEntry: 30,
    rsiExit: 68,
    stopAtr: 1.5,
    targetAtr: 3,
    supportDistancePct: 0.75,
  });
  assert.equal("type" in rules || "fast" in rules || "slow" in rules || "trend" in rules, false);
});
