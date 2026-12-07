export function parseCandleTimestamp(value: Date | string | null): Date | null {
  if (value === null) return null;
  const timestamp = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(timestamp.getTime())) {
    throw new Error("Database returned an invalid candle timestamp");
  }
  return timestamp;
}
