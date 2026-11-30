import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { BinanceConnectionError, validateBinanceReadOnlyCredentials } from "./binance-connection";

function readOnlyPermissions(overrides: Record<string, unknown> = {}) {
  return {
    enableReading: true,
    enableSpotAndMarginTrading: false,
    enableMargin: false,
    enableFutures: false,
    enableVanillaOptions: false,
    enableWithdrawals: false,
    enableInternalTransfer: false,
    permitsUniversalTransfer: false,
    ...overrides,
  };
}

test("Binance verification checks read-only permissions and retrieves the signed Spot account", async () => {
  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  const responses = [
    Response.json({
      ...readOnlyPermissions(),
      canTrade: true,
      canWithdraw: true,
    }),
    Response.json({ balances: [{ asset: "BTC", free: "0.12", locked: "0.03" }] }),
  ];
  globalThis.fetch = async (input, init) => {
    requests.push({ url: String(input), init });
    const response = responses.shift();
    assert.ok(response);
    return response;
  };
  try {
    const account = await validateBinanceReadOnlyCredentials("example-api-key", "example-api-secret");
    assert.deepEqual(account, { balances: [{ asset: "BTC", free: "0.12", locked: "0.03" }] });
    assert.match(requests[0].url, /^https:\/\/api\.binance\.com\/sapi\/v1\/account\/apiRestrictions\?/);
    assert.match(requests[1].url, /^https:\/\/api\.binance\.com\/api\/v3\/account\?/);
    assert.equal(new Headers(requests[0].init?.headers).get("X-MBX-APIKEY"), "example-api-key");
    assert.equal(new Headers(requests[1].init?.headers).get("X-MBX-APIKEY"), "example-api-key");
    assert.equal(requests.some(({ url }) => url.includes("example-api-secret")), false);
    for (const { url } of requests) {
      const signedUrl = new URL(url);
      const signature = signedUrl.searchParams.get("signature");
      signedUrl.searchParams.delete("signature");
      assert.equal(
        signature,
        createHmac("sha256", "example-api-secret").update(signedUrl.searchParams.toString()).digest("hex"),
      );
    }

    for (const permissions of [
      readOnlyPermissions({ enableSpotAndMarginTrading: true }),
      readOnlyPermissions({ enableWithdrawals: true }),
      readOnlyPermissions({ enableInternalTransfer: true }),
      readOnlyPermissions({ enableReading: false }),
    ]) {
      globalThis.fetch = async () => Response.json(permissions);
      await assert.rejects(
        validateBinanceReadOnlyCredentials("example-api-key", "example-api-secret"),
        (error: unknown) => error instanceof BinanceConnectionError &&
          error.status === 400 && error.state === "permissions_insufficient",
      );
    }

    globalThis.fetch = async () => Response.json({ enableReading: true });
    await assert.rejects(
      validateBinanceReadOnlyCredentials("example-api-key", "example-api-secret"),
      (error: unknown) => error instanceof BinanceConnectionError &&
        error.status === 400 && error.state === "permissions_insufficient",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Binance regional restrictions, rate limits and rejected signatures are classified safely", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(null, { status: 451 });
    await assert.rejects(
      validateBinanceReadOnlyCredentials("example-api-key", "example-api-secret"),
      (error: unknown) => error instanceof BinanceConnectionError &&
        error.status === 503 && /server region/.test(error.message),
    );

    globalThis.fetch = async () => new Response(JSON.stringify({ code: -1022, msg: "redacted test response" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
    await assert.rejects(
      validateBinanceReadOnlyCredentials("example-api-key", "example-api-secret"),
      (error: unknown) => error instanceof BinanceConnectionError &&
        error.status === 401 && error.state === "authentication_failed" &&
        /rejected/.test(error.message) && !error.message.includes("redacted"),
    );

    globalThis.fetch = async () => new Response(null, { status: 429 });
    await assert.rejects(
      validateBinanceReadOnlyCredentials("example-api-key", "example-api-secret"),
      (error: unknown) => error instanceof BinanceConnectionError &&
        error.status === 503 && error.state === "temporarily_unavailable",
    );

    globalThis.fetch = async () => { throw new Error("network detail"); };
    await assert.rejects(
      validateBinanceReadOnlyCredentials("example-api-key", "example-api-secret"),
      (error: unknown) => error instanceof BinanceConnectionError &&
        error.status === 503 && !error.message.includes("network detail"),
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("an account-read rejection is not reported as a successful connection", async () => {
  const originalFetch = globalThis.fetch;
  let callCount = 0;
  globalThis.fetch = async () => {
    callCount++;
    return callCount === 1
      ? Response.json(readOnlyPermissions())
      : new Response(JSON.stringify({ code: -2015 }), { status: 401 });
  };
  try {
    await assert.rejects(
      validateBinanceReadOnlyCredentials("example-api-key", "example-api-secret"),
      (error: unknown) => error instanceof BinanceConnectionError && error.state === "authentication_failed",
    );
    assert.equal(callCount, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("invalid Spot balance errors identify field names without exposing values", async () => {
  const originalFetch = globalThis.fetch;
  let callCount = 0;
  globalThis.fetch = async () => {
    callCount++;
    return callCount === 1
      ? Response.json(readOnlyPermissions())
      : Response.json({ balances: [{ asset: "BTC", free: "invalid-private-value", locked: "0.00" }] });
  };
  try {
    await assert.rejects(
      validateBinanceReadOnlyCredentials("example-api-key", "example-api-secret"),
      (error: unknown) => error instanceof BinanceConnectionError &&
        error.status === 502 &&
        error.message === "Binance returned an invalid Spot balance (free)." &&
        !error.message.includes("invalid-private-value"),
    );
    assert.equal(callCount, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
