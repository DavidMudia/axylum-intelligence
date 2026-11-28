import { and, eq } from "drizzle-orm";
import { db } from "@backend/db";
import { exchangeConnections } from "@backend/db/schema";
import { BinanceConnectionError, validateBinanceReadOnlyCredentials } from "@backend/lib/server/binance-connection";
import { buildBinancePortfolio } from "@backend/lib/server/binance-portfolio";
import { fetchBinanceSpotPrices, BinanceSpotPriceError } from "@backend/lib/server/binance-spot-prices";
import {
  decryptExchangeCredential,
  ExchangeCredentialConfigurationError,
  ExchangeCredentialDecryptionError,
} from "@backend/lib/server/exchange-credentials";
import { getSessionUser } from "@backend/lib/server/user-auth";
import { isSameOriginRequest } from "@backend/lib/server/request-origin";
import { withDatabaseConfiguration } from "@/lib/with-database-configuration";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(request: Request) {
  return withDatabaseConfiguration(async () => {
    if (!isSameOriginRequest(request)) return Response.json({ error: "Cross-origin request rejected" }, { status: 403 });
    const user = await getSessionUser(request);
    if (!user) return Response.json({ error: "Sign-in required" }, { status: 401 });

    let parsedBody: unknown;
    try {
      parsedBody = await request.json() as unknown;
    } catch {
      return Response.json({ error: "Request body must be valid JSON" }, { status: 400 });
    }
    if (!isRecord(parsedBody)) return Response.json({ error: "Request body must be a JSON object" }, { status: 400 });
    const body = parsedBody;
    if (
      typeof body.connectionId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.connectionId)
    ) {
      return Response.json({ error: "A valid Binance connection ID is required" }, { status: 400 });
    }

    const [connection] = await db.select().from(exchangeConnections).where(and(
      eq(exchangeConnections.id, body.connectionId),
      eq(exchangeConnections.userId, user.id),
      eq(exchangeConnections.exchange, "binance"),
    )).limit(1);
    if (!connection) return Response.json({ error: "Binance connection not found" }, { status: 404 });

    let apiKey: string;
    let apiSecret: string;
    try {
      apiKey = decryptExchangeCredential({
        ciphertext: connection.apiKeyCiphertext,
        nonce: connection.encryptionNonce,
        tag: connection.encryptionTag,
        version: connection.encryptionVersion,
      }, `exchange:${connection.id}:api-key`);
      apiSecret = decryptExchangeCredential({
        ciphertext: connection.apiSecretCiphertext,
        nonce: connection.apiSecretNonce,
        tag: connection.apiSecretTag,
        version: connection.encryptionVersion,
      }, `exchange:${connection.id}:api-secret`);
    } catch (error) {
      if (error instanceof ExchangeCredentialConfigurationError) {
        await db.update(exchangeConnections).set({ status: "temporarily_unavailable", updatedAt: new Date() })
          .where(and(eq(exchangeConnections.id, connection.id), eq(exchangeConnections.userId, user.id)));
        return Response.json({
          error: "Binance credential decryption is unavailable. Check the server encryption-key configuration.",
          status: "temporarily_unavailable",
        }, { status: 503, headers: { "Cache-Control": "no-store" } });
      }
      if (error instanceof ExchangeCredentialDecryptionError) {
        await db.update(exchangeConnections).set({ status: "temporarily_unavailable", updatedAt: new Date() })
          .where(and(eq(exchangeConnections.id, connection.id), eq(exchangeConnections.userId, user.id)));
        return Response.json({
          error: "Stored Binance credentials could not be decrypted. Reconnect this account.",
          status: "temporarily_unavailable",
        }, { status: 503, headers: { "Cache-Control": "no-store" } });
      }
      throw error;
    }

    let account;
    try {
      account = await validateBinanceReadOnlyCredentials(apiKey, apiSecret);
    } catch (error) {
      if (error instanceof BinanceConnectionError) {
        await db.update(exchangeConnections).set({ status: error.state, updatedAt: new Date() })
          .where(eq(exchangeConnections.id, connection.id));
        return Response.json({ error: error.message, status: error.state }, {
          status: error.status,
          headers: { "Cache-Control": "no-store" },
        });
      }
      throw error;
    }

    const symbols = [...new Set(account.balances
      .filter((balance) => /[1-9]/.test(balance.free) || /[1-9]/.test(balance.locked))
      .filter((balance) => balance.asset !== "USDT")
      .map((balance) => `${balance.asset}USDT`))];
    const priceBatches = [];
    let pricingError: string | null = null;
    if (symbols.length > 500) {
      pricingError = "This wallet contains too many distinct assets to price in a single refresh.";
    } else {
      for (let index = 0; index < symbols.length; index += 100) {
        priceBatches.push(symbols.slice(index, index + 100));
      }
    }
    let pricesBySymbol = new Map<string, string>();
    let priceRetrievedAt: Date | null = null;
    let priceCacheAgeMs: number | null = null;
    try {
      const results = pricingError ? [] : await Promise.all(priceBatches.map((batch) => fetchBinanceSpotPrices(batch)));
      for (const result of results) {
        for (const [symbol, price] of result.pricesBySymbol) pricesBySymbol.set(symbol, price);
      }
      if (results.length) {
        priceRetrievedAt = new Date(Math.min(...results.map((result) => result.retrievedAt.getTime())));
        priceCacheAgeMs = Math.max(...results.map((result) => result.cacheAgeMs));
      }
    } catch (error) {
      if (!(error instanceof BinanceSpotPriceError)) throw error;
      pricingError = error.message;
    }

    const syncedAt = new Date();
    const portfolio = buildBinancePortfolio(account.balances, pricesBySymbol);
    await db.update(exchangeConnections).set({ status: "connected", lastSyncAt: syncedAt, updatedAt: syncedAt })
      .where(and(eq(exchangeConnections.id, connection.id), eq(exchangeConnections.userId, user.id)));

    return Response.json({
      portfolio,
      connectionStatus: "connected",
      syncedAt,
      pricing: {
        source: "binance-spot",
        retrievedAt: priceRetrievedAt,
        cacheAgeMs: priceCacheAgeMs,
        error: pricingError,
      },
    }, { headers: { "Cache-Control": "no-store" } });
  });
}
