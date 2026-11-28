import { fetchBinanceSpotPrices, BinanceSpotPriceError } from "@backend/lib/server/binance-spot-prices";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const publicSpotSymbols = new Set(["BTCUSDT", "ETHUSDT"]);

export async function GET(request: Request) {
  const requested = new URL(request.url).searchParams.get("symbols")?.split(",") ?? ["BTCUSDT", "ETHUSDT"];
  const symbols = [...new Set(requested.map((symbol) => symbol.trim().toUpperCase()))];
  if (symbols.length === 0 || symbols.length > 2 || symbols.some((symbol) => !publicSpotSymbols.has(symbol))) {
    return Response.json({ error: "Only BTCUSDT and ETHUSDT Binance Spot prices are available." }, {
      status: 400,
      headers: { "Cache-Control": "no-store" },
    });
  }
  try {
    const result = await fetchBinanceSpotPrices(symbols);
    return Response.json({
      source: "binance-spot",
      retrievedAt: result.retrievedAt,
      cacheAgeMs: result.cacheAgeMs,
      quotes: symbols.map((symbol) => ({
        symbol,
        price: result.pricesBySymbol.get(symbol) ?? null,
        status: result.pricesBySymbol.has(symbol) ? "available" : "unavailable",
      })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof BinanceSpotPriceError) {
      return Response.json({ error: error.message }, { status: error.status, headers: { "Cache-Control": "no-store" } });
    }
    throw error;
  }
}
