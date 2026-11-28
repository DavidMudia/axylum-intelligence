export class BinanceSpotPriceError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export type BinanceSpotPrices = {
  pricesBySymbol: ReadonlyMap<string, string>;
  retrievedAt: Date;
  cacheAgeMs: number;
};

type CachedPrices = {
  pricesBySymbol: Map<string, string>;
  retrievedAt: Date;
};

const CACHE_TTL_MS = 3_000;
const priceCache = new Map<string, CachedPrices>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPositiveDecimal(value: unknown): value is string {
  if (typeof value !== "string" || !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) return false;
  return /[1-9]/.test(value);
}

function normalizeSymbols(symbols: string[]): string[] {
  const normalized = [...new Set(symbols)].sort();
  if (normalized.length > 100 || normalized.some((symbol) => !/^[A-Z0-9]{1,16}USDT$/.test(symbol))) {
    throw new BinanceSpotPriceError(400, "Only up to 100 direct USDT Spot pairs can be requested.");
  }
  return normalized;
}

export async function fetchBinanceSpotPrices(symbols: string[]): Promise<BinanceSpotPrices> {
  const requestedSymbols = normalizeSymbols(symbols);
  if (requestedSymbols.length === 0) {
    return { pricesBySymbol: new Map(), retrievedAt: new Date(), cacheAgeMs: 0 };
  }
  const cacheKey = requestedSymbols.join(",");
  const now = Date.now();
  const cached = priceCache.get(cacheKey);
  if (cached && now - cached.retrievedAt.getTime() < CACHE_TTL_MS) {
    return {
      pricesBySymbol: cached.pricesBySymbol,
      retrievedAt: cached.retrievedAt,
      cacheAgeMs: now - cached.retrievedAt.getTime(),
    };
  }

  const baseUrl = (process.env.BINANCE_REST_BASE_URL ?? "https://api.binance.com").replace(/\/+$/, "");
  let url: URL;
  try {
    url = new URL("/api/v3/ticker/price", `${baseUrl}/`);
    if (url.protocol !== "https:" || url.username || url.password) throw new Error("Invalid Binance Spot URL");
  } catch {
    throw new BinanceSpotPriceError(503, "Binance Spot price service is misconfigured.");
  }
  url.searchParams.set("symbols", JSON.stringify(requestedSymbols));
  let response: Response;
  try {
    response = await fetch(url, {
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
      redirect: "error",
    });
  } catch {
    throw new BinanceSpotPriceError(503, "Binance Spot prices are temporarily unavailable.");
  }
  if (!response.ok) {
    if (response.status === 418 || response.status === 429) {
      throw new BinanceSpotPriceError(503, "Binance Spot is temporarily rate-limiting price requests.");
    }
    if (response.status >= 500 || response.status === 451) {
      throw new BinanceSpotPriceError(503, "Binance Spot prices are temporarily unavailable.");
    }
    throw new BinanceSpotPriceError(502, `Binance Spot returned an unexpected response (HTTP ${response.status}).`);
  }

  let body: unknown;
  try {
    body = await response.json() as unknown;
  } catch {
    throw new BinanceSpotPriceError(502, "Binance Spot returned an invalid price response.");
  }
  if (!Array.isArray(body)) {
    throw new BinanceSpotPriceError(502, "Binance Spot returned an invalid price response.");
  }

  const pricesBySymbol = new Map<string, string>();
  const requested = new Set(requestedSymbols);
  for (const row of body) {
    if (isRecord(row) && typeof row.symbol === "string" && requested.has(row.symbol) && isPositiveDecimal(row.price)) {
      pricesBySymbol.set(row.symbol, row.price);
    }
  }
  if (pricesBySymbol.size === 0) {
    throw new BinanceSpotPriceError(502, "Binance Spot returned no valid prices for the requested symbols.");
  }
  const retrievedAt = new Date();
  if (priceCache.size >= 32 && !priceCache.has(cacheKey)) {
    const oldestCacheKey = priceCache.keys().next().value;
    if (oldestCacheKey) priceCache.delete(oldestCacheKey);
  }
  priceCache.set(cacheKey, { pricesBySymbol, retrievedAt });
  return { pricesBySymbol, retrievedAt, cacheAgeMs: 0 };
}
