import { createHmac } from "node:crypto";

export type BinanceConnectionState =
  | "authentication_failed"
  | "permissions_insufficient"
  | "temporarily_unavailable";

export class BinanceConnectionError extends Error {
  constructor(readonly status: number, message: string, readonly state: BinanceConnectionState = "temporarily_unavailable") {
    super(message);
  }
}

export type BinanceSpotBalance = {
  asset: string;
  free: string;
  locked: string;
};

export type BinanceSpotAccount = {
  balances: BinanceSpotBalance[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDecimal(value: unknown): value is string {
  return typeof value === "string" && /^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value);
}

function parseSpotBalance(
  value: unknown,
): { valid: true; balance: BinanceSpotBalance } | { valid: false; invalidFields: string[] } {
  if (!isRecord(value)) return { valid: false, invalidFields: ["entry"] };
  const invalidFields: string[] = [];
  if (typeof value.asset !== "string" || !/^[A-Z0-9]{1,20}$/.test(value.asset)) invalidFields.push("asset");
  if (!isDecimal(value.free)) invalidFields.push("free");
  if (!isDecimal(value.locked)) invalidFields.push("locked");
  if (invalidFields.length > 0) return { valid: false, invalidFields };
  if (typeof value.asset !== "string" || !isDecimal(value.free) || !isDecimal(value.locked)) {
    return { valid: false, invalidFields: ["entry"] };
  }
  return { valid: true, balance: { asset: value.asset, free: value.free, locked: value.locked } };
}

async function getBinanceErrorCode(response: Response): Promise<number | null> {
  try {
    const body: unknown = await response.clone().json();
    return isRecord(body) && typeof body.code === "number" ? body.code : null;
  } catch {
    return null;
  }
}

async function signedRequest(path: string, apiKey: string, apiSecret: string): Promise<unknown> {
  const query = new URLSearchParams({
    recvWindow: "5000",
    timestamp: String(Date.now()),
  });
  const signature = createHmac("sha256", apiSecret).update(query.toString()).digest("hex");
  query.set("signature", signature);
  let response: Response;
  try {
    response = await fetch(`https://api.binance.com${path}?${query}`, {
      headers: { "X-MBX-APIKEY": apiKey },
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
      redirect: "error",
    });
  } catch {
    throw new BinanceConnectionError(503, "Could not reach Binance. Check the connection and try again.");
  }
  if (!response.ok) {
    if (response.status === 451) {
      throw new BinanceConnectionError(503, "Binance is unavailable from this server region.");
    }
    if (response.status === 418 || response.status === 429) {
      throw new BinanceConnectionError(503, "Binance is temporarily rate-limiting requests. Try again shortly.");
    }
    if (response.status >= 500) {
      throw new BinanceConnectionError(503, "Binance is temporarily unavailable. Try again shortly.");
    }
    const code = await getBinanceErrorCode(response);
    if (code === -1021) {
      throw new BinanceConnectionError(503, "The Binance request timestamp was rejected. Try again shortly.");
    }
    if (response.status === 400 || response.status === 401 || response.status === 403) {
      throw new BinanceConnectionError(
        401,
        "Binance rejected the credentials or account-read request. Check the key, secret, IP restrictions, and reading permission.",
        "authentication_failed",
      );
    }
    throw new BinanceConnectionError(502, `Binance returned an unexpected response (HTTP ${response.status}).`);
  }

  try {
    return await response.json() as unknown;
  } catch {
    throw new BinanceConnectionError(502, "Binance returned an invalid response.");
  }
}

export async function validateBinanceReadOnlyCredentials(apiKey: string, apiSecret: string): Promise<BinanceSpotAccount> {
  const permissionsResponse = await signedRequest("/sapi/v1/account/apiRestrictions", apiKey, apiSecret);
  if (!isRecord(permissionsResponse)) {
    throw new BinanceConnectionError(502, "Binance returned an invalid API-key permissions response.");
  }

  const restrictedPermissions = [
    "enableSpotAndMarginTrading",
    "enableMargin",
    "enableFutures",
    "enableVanillaOptions",
    "enableWithdrawals",
    "enableInternalTransfer",
    "permitsUniversalTransfer",
  ];
  if (
    permissionsResponse.enableReading !== true ||
    restrictedPermissions.some((permission) => permissionsResponse[permission] !== false)
  ) {
    throw new BinanceConnectionError(
      400,
      "Use a read-only Binance key with reading enabled and all trading, withdrawal, and transfer permissions disabled.",
      "permissions_insufficient",
    );
  }

  const accountResponse = await signedRequest("/api/v3/account", apiKey, apiSecret);
  if (!isRecord(accountResponse) || !Array.isArray(accountResponse.balances)) {
    throw new BinanceConnectionError(502, "Binance returned an invalid Spot account response.");
  }
  const balances = accountResponse.balances.map((balance): BinanceSpotBalance => {
    const parsed = parseSpotBalance(balance);
    if (!parsed.valid) {
      throw new BinanceConnectionError(502, `Binance returned an invalid Spot balance (${parsed.invalidFields.join(", ")}).`);
    }
    return parsed.balance;
  });
  return { balances };
}
