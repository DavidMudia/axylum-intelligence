import { and, eq } from "drizzle-orm";
import { db } from "@backend/db";
import { backtestRuns } from "@backend/db/schema";
import { getSessionUser } from "@backend/lib/server/user-auth";
import { withDatabaseConfiguration } from "@/lib/with-database-configuration";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: { params: Promise<{ runId: string }> },
) {
  return withDatabaseConfiguration(async () => {
    const user = await getSessionUser(request);
    if (!user) return Response.json({ error: "Sign-in required" }, { status: 401 });

    const { runId: rawRunId } = await context.params;
    if (!/^[1-9]\d*$/.test(rawRunId)) return Response.json({ error: "Invalid backtest ID" }, { status: 400 });
    const runId = Number(rawRunId);
    if (!Number.isSafeInteger(runId)) return Response.json({ error: "Invalid backtest ID" }, { status: 400 });

    const [run] = await db.select({
      id: backtestRuns.id,
      strategySlug: backtestRuns.strategySlug,
      strategyVersion: backtestRuns.strategyVersion,
      symbol: backtestRuns.symbol,
      interval: backtestRuns.interval,
      fromTime: backtestRuns.fromTime,
      toTime: backtestRuns.toTime,
      metrics: backtestRuns.metrics,
      equityCurve: backtestRuns.equityCurve,
      trades: backtestRuns.trades,
      createdAt: backtestRuns.createdAt,
    }).from(backtestRuns).where(and(
      eq(backtestRuns.id, runId),
      eq(backtestRuns.ownerUserId, user.id),
    )).limit(1);

    if (!run) return Response.json({ error: "Backtest not found" }, { status: 404 });
    return Response.json({ backtest: run }, { headers: { "Cache-Control": "no-store" } });
  });
}
