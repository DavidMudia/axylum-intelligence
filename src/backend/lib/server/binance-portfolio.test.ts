import assert from "node:assert/strict";
import test from "node:test";
import { buildBinancePortfolio } from "./binance-portfolio";

test("portfolio values available and locked Spot balances with exact decimals", () => {
  const result = buildBinancePortfolio([
    { asset: "BTC", free: "0.1", locked: "0.02" },
    { asset: "USDT", free: "35", locked: "5" },
    { asset: "ZERO", free: "0.000", locked: "0" },
  ], new Map([["BTCUSDT", "60000.00"]]));

  assert.equal(result.valuationComplete, true);
  assert.equal(result.totalValueUsdt, "7240");
  assert.equal(result.availableValueUsdt, "6035");
  assert.equal(result.lockedValueUsdt, "1205");
  assert.deepEqual(result.assets.map((asset) => asset.asset), ["BTC", "USDT"]);
  assert.equal(result.assets[0].valueUsdt, "7200");
  assert.equal(result.assets[0].free, "0.1");
  assert.equal(result.assets[0].locked, "0.02");
});

test("unpriced assets remain visible and make total valuation explicitly incomplete", () => {
  const result = buildBinancePortfolio([
    { asset: "USDT", free: "10", locked: "0" },
    { asset: "UNKNOWN", free: "2.5", locked: "0" },
  ], new Map());

  assert.equal(result.valuationComplete, false);
  assert.equal(result.totalValueUsdt, null);
  assert.equal(result.pricedValueUsdt, "10");
  assert.equal(result.assets.find((asset) => asset.asset === "UNKNOWN")?.priceUsdt, null);
  assert.equal(result.assets.find((asset) => asset.asset === "UNKNOWN")?.valueUsdt, null);
  assert.equal(result.assets.find((asset) => asset.asset === "UNKNOWN")?.allocationPct, null);
});
