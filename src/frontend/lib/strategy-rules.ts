const CONFIGURABLE_RULE_KEYS = {
  "ema-trend": ["rsiMin", "rsiMax", "stopAtr", "targetAtr", "volumeRatioMin"],
  "rsi-reversal": ["rsiEntry", "rsiExit", "stopAtr", "targetAtr", "supportDistancePct"],
} as const;

export type StrategySlug = keyof typeof CONFIGURABLE_RULE_KEYS;

export function getConfigurableStrategyRules(
  slug: StrategySlug,
  rules: Record<string, number>,
): Record<string, number> {
  const keys = CONFIGURABLE_RULE_KEYS[slug];
  return Object.fromEntries(keys.map((key) => [key, rules[key]]));
}
