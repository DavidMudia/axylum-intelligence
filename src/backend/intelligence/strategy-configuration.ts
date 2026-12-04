export const CONFIGURABLE_STRATEGY_RULES = {
  "ema-trend": {
    rsiMin: [20, 60],
    rsiMax: [40, 80],
    volumeRatioMin: [0.1, 5],
    stopAtr: [0.5, 4],
    targetAtr: [1, 8],
  },
  "rsi-reversal": {
    rsiEntry: [10, 40],
    rsiExit: [55, 90],
    supportDistancePct: [0.1, 3],
    stopAtr: [0.5, 4],
    targetAtr: [1, 8],
  },
} as const;

export type ConfigurableStrategySlug = keyof typeof CONFIGURABLE_STRATEGY_RULES;

export type StrategyConfigurationResult =
  | { rules: Record<string, unknown> }
  | { error: string };

export function configureStrategyRules(
  slug: ConfigurableStrategySlug,
  currentRules: Record<string, unknown>,
  submittedRules: Record<string, unknown>,
  minimumRiskReward: number,
): StrategyConfigurationResult {
  const permitted = CONFIGURABLE_STRATEGY_RULES[slug];
  if (Object.keys(submittedRules).some((key) => !Object.hasOwn(permitted, key))) {
    return { error: "One or more submitted rules are not configurable for this strategy" };
  }

  const rules = { ...currentRules };
  for (const [key, range] of Object.entries(permitted)) {
    if (!(key in submittedRules)) continue;
    const value = submittedRules[key];
    if (typeof value !== "number" || !Number.isFinite(value) || value < range[0] || value > range[1]) {
      return { error: `${key} must be a number between ${range[0]} and ${range[1]}` };
    }
    rules[key] = value;
  }

  const minimumEntry = Number(rules.rsiMin ?? 40);
  const maximumEntry = Number(rules.rsiMax ?? 68);
  const oversold = Number(rules.rsiEntry ?? 30);
  const exit = Number(rules.rsiExit ?? 68);
  const stopMultiple = Number(rules.stopAtr ?? 1.5);
  const targetMultiple = Number(rules.targetAtr ?? 3);
  if ((slug === "ema-trend" && minimumEntry >= maximumEntry) ||
    (slug === "rsi-reversal" && oversold >= exit) ||
    !Number.isFinite(minimumRiskReward) ||
    minimumRiskReward <= 0 ||
    targetMultiple / stopMultiple < minimumRiskReward) {
    return {
      error: "Entry thresholds must be ordered correctly and target/stop multiples must meet the configured minimum risk/reward.",
    };
  }

  return { rules };
}
