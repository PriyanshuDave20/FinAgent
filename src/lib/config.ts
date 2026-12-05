/**
 * Runtime configuration (port of backend/app/config.py — only the settings
 * the app actually consumes). Reads process.env with Python defaults.
 */

function num(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export const config = {
  appName: process.env.APP_NAME ?? "FinOps Reconciliation Agent",
  debug: process.env.DEBUG === "true" || process.env.DEBUG === "1",

  /** Root for local file-based memory / uploads (fallback backend). */
  dataDir: process.env.DATA_DIR ?? "./data",

  /** Bounded revision loop settings. */
  maxRevisionLoops: num(process.env.MAX_REVISION_LOOPS, 3),
  /** Target match rate for the validation node (Python hardcoded 0.90). */
  targetMatchRate: num(process.env.TARGET_MATCH_RATE, 0.90),
  /** Minimum confidence tier for auto-reconcile (informational). */
  minMatchConfidence: num(process.env.MIN_MATCH_CONFIDENCE, 0.85),

  /** Default goal when a request omits it. */
  defaultGoal:
    process.env.DEFAULT_GOAL ??
    "Reconcile bank statements to ERP entries with 90%+ match rate",

  /**
   * When "1", run reconciliation inline (awaited before responding) instead
   * of via after(). Useful for tests and deterministic local runs.
   */
  inlineRun: process.env.INLINE_RUN === "1",

  // --- finance suite -----------------------------------------------------
  /** Share of net business income suggested for the tax set-aside. */
  taxSetAsideRate: num(process.env.TAX_SET_ASIDE_RATE, 0.25),
  /** Charges within this many days and the same amount are duplicate suspects. */
  duplicateWindowDays: num(process.env.DUPLICATE_WINDOW_DAYS, 3),
  /** Recurrences required before a merchant counts as a subscription. */
  subscriptionMinOccurrences: num(process.env.SUBSCRIPTION_MIN_OCCURRENCES, 3),
  /** Months of cash-flow projection (trend-based). */
  forecastMonths: num(process.env.FORECAST_MONTHS, 3),
  /** A charge at least this many times the merchant's median is "unusual". */
  unusualRatio: num(process.env.UNUSUAL_RATIO, 2.5),
  /**
   * Optional. When set, the finance copilot falls back to Claude for
   * questions the deterministic rule engine can't answer. Never required —
   * the copilot is fully functional without it.
   */
  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? "",
  /** Model used for the optional copilot fallback. */
  anthropicModel: process.env.ANTHROPIC_MODEL ?? "claude-opus-4-6",
};

export type Config = typeof config;
