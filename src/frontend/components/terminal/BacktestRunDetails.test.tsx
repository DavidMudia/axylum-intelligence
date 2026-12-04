import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BacktestRunDetails, fetchPersistedBacktestRun, type PersistedBacktestRun } from "./BacktestRunDetails";

const run: PersistedBacktestRun = {
  id: 42,
  strategySlug: "ema-trend",
  strategyVersion: 3,
  symbol: "BTCUSDT",
  interval: "1m",
  fromTime: "2026-12-01T00:00:00.000Z",
  toTime: "2026-12-02T00:00:00.000Z",
  createdAt: "2026-12-03T08:44:37.000Z",
  metrics: {
    inSample: {
      totalReturnPct: -5.06,
      winRatePct: 25,
      profitFactor: 0.6,
      maxDrawdownPct: 8.2,
      averageProfit: 10,
      averageLoss: 20,
      sharpeRatio: -0.5,
      trades: 4,
      fees: 12,
      slippage: 3,
    },
    outOfSample: {
      totalReturnPct: -2.8,
      winRatePct: 50,
      profitFactor: 0.8,
      maxDrawdownPct: 4.1,
      averageProfit: 15,
      averageLoss: 25,
      sharpeRatio: -0.2,
      trades: 2,
      fees: 6,
      slippage: 2,
    },
  },
  equityCurve: [
    { time: Date.parse("2026-12-01T00:00:00.000Z"), strategy: 100_000, benchmark: 100_000 },
    { time: Date.parse("2026-12-02T00:00:00.000Z"), strategy: 92_000, benchmark: 101_000 },
  ],
  trades: [
    {
      entryTime: "2026-12-01T01:00:00.000Z",
      exitTime: "2026-12-01T02:00:00.000Z",
      entryPrice: 100_000,
      exitPrice: 101_000,
      quantity: 0.01,
      netPnl: 8,
      returnPct: 0.8,
      exitReason: "take_profit",
    },
    {
      entryTime: "2026-12-01T03:00:00.000Z",
      exitTime: "2026-12-01T04:00:00.000Z",
      entryPrice: 101_000,
      exitPrice: 99_000,
      quantity: 0.01,
      netPnl: -22,
      returnPct: -2.2,
      exitReason: "stop_loss",
    },
  ],
};

test("historical detail loader requests the selected record and returns its persisted response", async () => {
  let requestedUrl = "";
  const savedRun = { ...run, trades: [{ ...run.trades[0], netPnl: 123.45 }] };
  const loaded = await fetchPersistedBacktestRun(42, async (input) => {
    requestedUrl = String(input);
    return Response.json({ backtest: savedRun });
  });

  assert.equal(requestedUrl, "/api/strategies/backtests/42");
  assert.equal(loaded.trades[0].netPnl, 123.45);
  assert.equal(loaded.equityCurve[1].strategy, 92_000);
});

test("historical detail loader surfaces missing-record errors", async () => {
  await assert.rejects(
    fetchPersistedBacktestRun(42, async () => Response.json({ error: "Backtest not found" }, { status: 404 })),
    /Backtest not found/,
  );
});

test("historical detail renders persisted results, trades, and unavailable metrics honestly", () => {
  const html = renderToStaticMarkup(createElement(BacktestRunDetails, { run, onClose: () => undefined }));

  assert.match(html, /EMA Trend Confirmation · v3/);
  assert.match(html, /BTCUSDT · 1m/);
  assert.match(html, /-5\.06%/);
  assert.match(html, /-2\.80%/);
  assert.match(html, /Not stored/);
  assert.match(html, /Pre-cost trade P&amp;L is unavailable/);
  assert.match(html, /100,000\.00/);
  assert.match(html, /92,000\.00/);
  assert.match(html, /2026-12-01 01:00:00/);
  assert.match(html, /take profit/);
  assert.match(html, /−\$22\.00/);
});

test("historical detail marks balances and costs unavailable when older records lack them", () => {
  const legacyRun: PersistedBacktestRun = {
    ...run,
    equityCurve: run.equityCurve.slice(0, 1),
    metrics: {
      ...run.metrics,
      inSample: { ...run.metrics.inSample, fees: undefined, slippage: undefined },
    },
  };
  const html = renderToStaticMarkup(createElement(BacktestRunDetails, { run: legacyRun, onClose: () => undefined }));

  assert.match(html, /Not stored for this record/);
  assert.match(html, /Not stored \/ Not stored/);
});
