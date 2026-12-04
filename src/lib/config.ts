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
};

export type Config = typeof config;
