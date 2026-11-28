import type { BinanceSpotBalance } from "./binance-connection";

type Decimal = { units: bigint; scale: number };

export type BinancePortfolioAsset = {
  asset: string;
  free: string;
  locked: string;
  total: string;
  priceUsdt: string | null;
  valueUsdt: string | null;
  allocationPct: string | null;
};

export type BinancePortfolio = {
  assets: BinancePortfolioAsset[];
  totalValueUsdt: string | null;
  pricedValueUsdt: string;
  availableValueUsdt: string;
  lockedValueUsdt: string;
  valuationComplete: boolean;
};

function parseDecimal(value: string): Decimal {
  const [whole, fraction = ""] = value.split(".");
  return { units: BigInt(`${whole}${fraction}`), scale: fraction.length };
}

function atScale(value: Decimal, scale: number): bigint {
  return value.units * BigInt(10) ** BigInt(scale - value.scale);
}

function add(left: Decimal, right: Decimal): Decimal {
  const scale = Math.max(left.scale, right.scale);
  return { units: atScale(left, scale) + atScale(right, scale), scale };
}

function multiply(left: Decimal, right: Decimal): Decimal {
  return { units: left.units * right.units, scale: left.scale + right.scale };
}

function formatDecimal(value: Decimal): string {
  const negative = value.units < BigInt(0);
  const digits = (negative ? -value.units : value.units).toString().padStart(value.scale + 1, "0");
  if (value.scale === 0) return `${negative ? "-" : ""}${digits}`;
  const whole = digits.slice(0, -value.scale);
  const fraction = digits.slice(-value.scale).replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}

function isZero(value: Decimal): boolean {
  return value.units === BigInt(0);
}

function allocationPercent(value: Decimal, total: Decimal): string | null {
  if (total.units === BigInt(0)) return null;
  const scale = Math.max(value.scale, total.scale);
  const numerator = atScale(value, scale) * BigInt(1_000_000);
  const denominator = atScale(total, scale);
  const rounded = (numerator + denominator / BigInt(2)) / denominator;
  return formatDecimal({ units: rounded, scale: 4 });
}

export function buildBinancePortfolio(
  balances: BinanceSpotBalance[],
  pricesBySymbol: ReadonlyMap<string, string>,
): BinancePortfolio {
  const assets = balances
    .map((balance) => {
      const free = parseDecimal(balance.free);
      const locked = parseDecimal(balance.locked);
      const total = add(free, locked);
      if (isZero(total)) return null;
      const priceValue = balance.asset === "USDT" ? "1" : pricesBySymbol.get(`${balance.asset}USDT`) ?? null;
      const price = priceValue === null ? null : parseDecimal(priceValue);
      const value = price === null ? null : multiply(total, price);
      const availableValue = price === null ? null : multiply(free, price);
      const lockedValue = price === null ? null : multiply(locked, price);
      return { asset: balance.asset, free, locked, total, price, value, availableValue, lockedValue };
    })
    .filter((asset): asset is NonNullable<typeof asset> => asset !== null);

  let pricedValue: Decimal = { units: BigInt(0), scale: 0 };
  let availableValue: Decimal = { units: BigInt(0), scale: 0 };
  let lockedValue: Decimal = { units: BigInt(0), scale: 0 };
  for (const asset of assets) {
    if (asset.value) pricedValue = add(pricedValue, asset.value);
    if (asset.availableValue) availableValue = add(availableValue, asset.availableValue);
    if (asset.lockedValue) lockedValue = add(lockedValue, asset.lockedValue);
  }
  const valuationComplete = assets.every((asset) => asset.value !== null);

  const normalizedAssets = [...assets]
    .sort((left, right) => {
      if (left.value === null) return right.value === null ? left.asset.localeCompare(right.asset) : 1;
      if (right.value === null) return -1;
      const scale = Math.max(left.value.scale, right.value.scale);
      const leftValue = atScale(left.value, scale);
      const rightValue = atScale(right.value, scale);
      return leftValue === rightValue ? left.asset.localeCompare(right.asset) : leftValue > rightValue ? -1 : 1;
    })
    .map((asset) => ({
      asset: asset.asset,
      free: formatDecimal(asset.free),
      locked: formatDecimal(asset.locked),
      total: formatDecimal(asset.total),
      priceUsdt: asset.price ? formatDecimal(asset.price) : null,
      valueUsdt: asset.value ? formatDecimal(asset.value) : null,
      allocationPct: valuationComplete && asset.value ? allocationPercent(asset.value, pricedValue) : null,
    }));

  return {
    assets: normalizedAssets,
    totalValueUsdt: valuationComplete ? formatDecimal(pricedValue) : null,
    pricedValueUsdt: formatDecimal(pricedValue),
    availableValueUsdt: formatDecimal(availableValue),
    lockedValueUsdt: formatDecimal(lockedValue),
    valuationComplete,
  };
}
