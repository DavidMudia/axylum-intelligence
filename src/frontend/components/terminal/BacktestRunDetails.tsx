"use client";

import { LineChart } from "@/components/charts/LineChart";
import { Button, Panel, PanelHeader } from "@/components/glass";
import { fmtDateTime, fmtPrice, fmtUsd } from "@/lib/format";

type BacktestStats = {
  totalReturnPct: number;
  winRatePct: number;
  profitFactor: number | null;
  maxDrawdownPct: number;
  averageProfit: number;
  averageLoss: number;
  sharpeRatio: number;
  trades: number;
  fees?: number;
  slippage?: number;
};

export type PersistedBacktestRun = {
  id: number;
  strategySlug: string;
  strategyVersion: number;
  symbol: string;
  interval: string;
  fromTime: string;
  toTime: string;
  createdAt: string;
  metrics: {
    inSample: BacktestStats;
    outOfSample: BacktestStats;
  };
  equityCurve: Array<{ time: number; strategy: number; benchmark: number }>;
  trades: Array<{
    entryTime: string;
    exitTime: string;
    entryPrice: number;
    exitPrice: number;
    quantity: number;
    netPnl: number;
    returnPct: number;
    exitReason: string;
  }>;
};

export async function fetchPersistedBacktestRun(
  runId: number,
  request: typeof fetch = fetch,
): Promise<PersistedBacktestRun> {
  const response = await request(`/api/strategies/backtests/${runId}`, { cache: "no-store" });
  const body = await response.json() as { backtest?: PersistedBacktestRun; error?: string };
  if (!response.ok) throw new Error(body.error ?? `Request failed (${response.status})`);
  if (!body.backtest) throw new Error("Backtest response did not include a saved run");
  return body.backtest;
}

const STRATEGY_NAMES: Record<string, string> = {
  "ema-trend": "EMA Trend Confirmation",
  "rsi-reversal": "RSI Support Reversal",
};

const fmtPct = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(value) ? "—" : `${value.toFixed(2)}%`;
const fmtMetric = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(value) ? "—" : value.toFixed(2);
const fmtCost = (value: number | undefined) => value === undefined || !Number.isFinite(value) ? "Not stored" : fmtUsd(value);

function summarizeTrades(trades: PersistedBacktestRun["trades"]) {
  const winners = trades.filter((trade) => Number.isFinite(trade.netPnl) && trade.netPnl > 0);
  const losers = trades.filter((trade) => Number.isFinite(trade.netPnl) && trade.netPnl < 0);
  const counted = winners.length + losers.length +
    trades.filter((trade) => Number.isFinite(trade.netPnl) && trade.netPnl === 0).length;
  const winningPnl = winners.reduce((sum, trade) => sum + trade.netPnl, 0);
  const losingPnl = losers.reduce((sum, trade) => sum + trade.netPnl, 0);
  return {
    winners: winners.length,
    losers: losers.length,
    winRatePct: counted ? winners.length / counted * 100 : null,
    averageWinner: winners.length ? winningPnl / winners.length : null,
    averageLoser: losers.length ? losingPnl / losers.length : null,
  };
}

function Value({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0 rounded-lg border hairline bg-white/[0.025] px-3 py-2.5">
      <div className="text-[10px] text-fg-3">{label}</div>
      <div className="mt-1 break-words text-[12px] font-medium text-fg">{value}</div>
      {note && <div className="mt-1 text-[10px] leading-relaxed text-fg-3">{note}</div>}
    </div>
  );
}

export function BacktestRunDetails({ run, onClose }: { run: PersistedBacktestRun; onClose: () => void }) {
  const stats = summarizeTrades(run.trades);
  const firstCurvePoint = run.equityCurve[0];
  const lastCurvePoint = run.equityCurve[run.equityCurve.length - 1];
  const endTime = new Date(run.toTime).getTime();
  const endingBalance = lastCurvePoint && lastCurvePoint.time === endTime ? lastCurvePoint.strategy : null;
  const strategyName = STRATEGY_NAMES[run.strategySlug] ?? run.strategySlug;

  return (
    <Panel hover={false}>
      <PanelHeader
        eyebrow={`Persisted backtest · ${fmtDateTime(run.createdAt)}`}
        title={`${strategyName} · v${run.strategyVersion}`}
        action={<Button onClick={onClose}>Back to history</Button>}
      />
      <div className="space-y-5 px-5 pb-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Value label="Execution market / timeframe" value={`${run.symbol} · ${run.interval}`} />
          <Value label="Backtest date range" value={`${fmtDateTime(run.fromTime)} – ${fmtDateTime(run.toTime)}`} />
          <Value label="Starting simulated balance" value={firstCurvePoint ? fmtUsd(firstCurvePoint.strategy) : "Not stored"} />
          <Value
            label="Ending simulated balance"
            value={endingBalance === null ? "Not stored for this record" : fmtUsd(endingBalance)}
            note={endingBalance === null ? "The persisted sampled curve does not include its final candle." : undefined}
          />
          <Value label="In-sample return" value={fmtPct(run.metrics.inSample.totalReturnPct)} />
          <Value label="Out-of-sample return" value={fmtPct(run.metrics.outOfSample.totalReturnPct)} />
          <Value label="Total / winning / losing trades" value={`${run.trades.length} / ${stats.winners} / ${stats.losers}`} />
          <Value label="Win rate from persisted trades" value={fmtPct(stats.winRatePct)} />
          <Value label="Profit factor · IS / OOS" value={`${fmtMetric(run.metrics.inSample.profitFactor)} / ${fmtMetric(run.metrics.outOfSample.profitFactor)}`} />
          <Value label="Maximum drawdown · IS / OOS" value={`${fmtPct(run.metrics.inSample.maxDrawdownPct)} / ${fmtPct(run.metrics.outOfSample.maxDrawdownPct)}`} />
          <Value label="Average net win / loss" value={`${stats.averageWinner === null ? "—" : fmtUsd(stats.averageWinner)} / ${stats.averageLoser === null ? "—" : fmtUsd(stats.averageLoser)}`} />
          <Value
            label="Gross profit / gross loss"
            value="Not stored"
            note="Pre-cost trade P&L is unavailable; the record stores net P&L only."
          />
          <Value label="In-sample fees / slippage" value={`${fmtCost(run.metrics.inSample.fees)} / ${fmtCost(run.metrics.inSample.slippage)}`} />
          <Value label="Out-of-sample fees / slippage" value={`${fmtCost(run.metrics.outOfSample.fees)} / ${fmtCost(run.metrics.outOfSample.slippage)}`} />
        </div>

        <section>
          <h4 className="mb-2 text-[12px] font-medium text-fg">Persisted equity curve</h4>
          {run.equityCurve.length > 1 ? (
            <LineChart
              height={240}
              series={[
                { data: run.equityCurve.map((point) => point.benchmark), color: "rgba(163,171,187,0.7)", dashed: true, label: "Buy and hold" },
                { data: run.equityCurve.map((point) => point.strategy), color: "#5b8def", area: true, label: "Strategy" },
              ]}
              yFormat={(value) => fmtUsd(value, 0)}
              xLabels={(index) => fmtDateTime(run.equityCurve[index].time).slice(0, 10)}
            />
          ) : (
            <p className="rounded-lg border hairline px-3 py-4 text-[11px] text-fg-3">No persisted equity-curve points are available.</p>
          )}
        </section>

        <section>
          <h4 className="mb-2 text-[12px] font-medium text-fg">Persisted trade history</h4>
          {run.trades.length ? (
            <div className="overflow-x-auto rounded-lg border hairline">
              <table className="w-full min-w-[760px] text-left text-[11px]">
                <thead className="bg-white/[0.03] text-fg-3">
                  <tr>
                    <th className="px-3 py-2 font-medium">Entry</th>
                    <th className="px-3 py-2 font-medium">Exit</th>
                    <th className="px-3 py-2 font-medium">Entry price</th>
                    <th className="px-3 py-2 font-medium">Exit price</th>
                    <th className="px-3 py-2 font-medium">Quantity</th>
                    <th className="px-3 py-2 font-medium">Net P&amp;L</th>
                    <th className="px-3 py-2 font-medium">Return</th>
                    <th className="px-3 py-2 font-medium">Exit reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-fg-2">
                  {run.trades.map((trade, index) => (
                    <tr key={`${trade.entryTime}-${trade.exitTime}-${index}`}>
                      <td className="whitespace-nowrap px-3 py-2">{fmtDateTime(trade.entryTime)}</td>
                      <td className="whitespace-nowrap px-3 py-2">{fmtDateTime(trade.exitTime)}</td>
                      <td className="px-3 py-2">{fmtPrice(trade.entryPrice)}</td>
                      <td className="px-3 py-2">{fmtPrice(trade.exitPrice)}</td>
                      <td className="px-3 py-2">{trade.quantity.toPrecision(6)}</td>
                      <td className="px-3 py-2">{fmtUsd(trade.netPnl)}</td>
                      <td className="px-3 py-2">{fmtPct(trade.returnPct)}</td>
                      <td className="px-3 py-2">{trade.exitReason.replaceAll("_", " ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="rounded-lg border hairline px-3 py-4 text-[11px] text-fg-3">No trades were persisted for this backtest.</p>
          )}
          <p className="mt-2 text-[10px] text-fg-3">Per-trade fees and slippage are not stored; aggregate execution costs are shown separately for each sample.</p>
        </section>
      </div>
    </Panel>
  );
}
