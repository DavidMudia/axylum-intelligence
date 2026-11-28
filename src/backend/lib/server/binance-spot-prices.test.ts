import assert from "node:assert/strict";
import test from "node:test";
import { BinanceSpotPriceError, fetchBinanceSpotPrices } from "./binance-spot-prices";

test("Spot price retrieval returns only requested Binance Spot symbols", async () => {
  const originalFetch = globalThis.fetch;
  const originalBaseUrl = process.env.BINANCE_REST_BASE_URL;
  process.env.BINANCE_REST_BASE_URL = "https://spot-test.example";
  let requestUrl = "";
  globalThis.fetch = async (input) => {
    requestUrl = String(input);
    return Response.json([
      { symbol: "BTCUSDT", price: "60000.125" },
      { symbol: "ETHUSDT", price: "1700.5" },
      { symbol: "OTHERUSDT", price: "9" },
    ]);
  };
  try {
    const result = await fetchBinanceSpotPrices(["ETHUSDT", "BTCUSDT"]);
    assert.equal(result.pricesBySymbol.get("BTCUSDT"), "60000.125");
    assert.equal(result.pricesBySymbol.get("ETHUSDT"), "1700.5");
    assert.equal(result.pricesBySymbol.has("OTHERUSDT"), false);
    assert.match(requestUrl, /^https:\/\/spot-test\.example\/api\/v3\/ticker\/price\?/);
    assert.equal(new URL(requestUrl).searchParams.get("symbols"), '["BTCUSDT","ETHUSDT"]');
  } finally {
    globalThis.fetch = originalFetch;
    if (originalBaseUrl === undefined) delete process.env.BINANCE_REST_BASE_URL;
    else process.env.BINANCE_REST_BASE_URL = originalBaseUrl;
  }
});

test("expired cached prices are never served when Binance is unavailable", async () => {
  const originalFetch = globalThis.fetch;
  const originalNow = Date.now;
  const originalBaseUrl = process.env.BINANCE_REST_BASE_URL;
  process.env.BINANCE_REST_BASE_URL = "https://stale-test.example";
  let now = originalNow();
  let requestCount = 0;
  Date.now = () => now;
  globalThis.fetch = async () => {
    requestCount++;
    return requestCount === 1 ? Response.json([{ symbol: "STALEUSDT", price: "1" }]) : new Response(null, { status: 429 });
  };
  try {
    assert.equal((await fetchBinanceSpotPrices(["STALEUSDT"])).pricesBySymbol.get("STALEUSDT"), "1");
    now += 4_000;
    await assert.rejects(
      fetchBinanceSpotPrices(["STALEUSDT"]),
      (error: unknown) => error instanceof BinanceSpotPriceError &&
        error.status === 503 && /rate-limiting/.test(error.message),
    );
    assert.equal(requestCount, 2);
  } finally {
    Date.now = originalNow;
    globalThis.fetch = originalFetch;
    if (originalBaseUrl === undefined) delete process.env.BINANCE_REST_BASE_URL;
    else process.env.BINANCE_REST_BASE_URL = originalBaseUrl;
  }
});
