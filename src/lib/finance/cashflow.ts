/**
 * Cash-flow engine — monthly money-in vs money-out plus a deterministic,
 * trend-based forecast. No LLM, no Date.now: every number derives from the
 * transaction dates alone, so output is pure and reproducible.
 *
 * Method (matches the contract in models/finance.ts):
 * - Transfers (is_transfer=true) are excluded from every figure.
 * - Non-transfer rows bucket by "YYYY-MM" (first 7 chars of the ISO date).
 *   Gap months between the first and last data month appear with zeros.
 * - Forecast: base inflow/outflow = mean of the LAST 3 data months (or all
 *   when fewer). Trend = least-squares slope over the monthly net series,
 *   clamped to ±25% of the average monthly outflow. Projected month k
 *   (1-based): inflow = max(0, baseIn + slope*k*0.5),
 *   outflow = max(0, baseOut − slope*k*0.5), net = inflow − outflow.
 * - With fewer than 2 data months the projection is flat and `method`
 *   notes the insufficient history.
 */
import type {
  CashFlowSummary,
  FinanceTransaction,
  ForecastMonth,
  MonthlyFlow,
} from "@/lib/models/finance";

/** Round to 2 decimals (money). */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** "YYYY-MM" shifted by n calendar months (pure arithmetic, year rollover safe). */
function addMonths(key: string, n: number): string {
  const year = Number(key.slice(0, 4));
  const month = Number(key.slice(5, 7)) - 1;
  const total = year * 12 + month + n;
  const y = Math.floor(total / 12);
  const m = ((total % 12) + 12) % 12;
  return `${String(y).padStart(4, "0")}-${String(m + 1).padStart(2, "0")}`;
}

interface MonthAccumulator {
  inflow: number;
  /** Absolute sum of negative amounts. */
  outflow: number;
  count: number;
}

export function computeCashFlow(
  txns: FinanceTransaction[],
  opts: { forecastMonths: number },
): CashFlowSummary {
  const forecastMonths = Math.max(0, Math.floor(opts.forecastMonths));

  // 1. Bucket non-transfer rows by month.
  const buckets = new Map<string, MonthAccumulator>();
  for (const txn of txns) {
    if (txn.is_transfer) continue;
    const key = txn.date.slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(key)) continue; // guard malformed dates
    const acc = buckets.get(key) ?? { inflow: 0, outflow: 0, count: 0 };
    if (txn.amount > 0) acc.inflow += txn.amount;
    else if (txn.amount < 0) acc.outflow += -txn.amount;
    acc.count += 1;
    buckets.set(key, acc);
  }

  // "YYYY-MM" keys sort lexicographically == chronologically.
  const keys = [...buckets.keys()].sort();

  // Fill gap months between the first and last data month with zeros.
  const months: MonthlyFlow[] = [];
  if (keys.length > 0) {
    const byKey = new Map(keys.map((k) => [k, buckets.get(k)!]));
    let cursor = keys[0];
    const last = keys[keys.length - 1];
    while (cursor <= last) {
      const acc = byKey.get(cursor);
      const inflow = round2(acc?.inflow ?? 0);
      const outflow = round2(acc?.outflow ?? 0);
      months.push({
        month: cursor,
        inflow,
        outflow,
        net: round2(inflow - outflow),
        txn_count: acc?.count ?? 0,
      });
      cursor = addMonths(cursor, 1);
    }
  }

  // 2. Totals across all months.
  const totalInflow = round2(months.reduce((s, m) => s + m.inflow, 0));
  const totalOutflow = round2(months.reduce((s, m) => s + m.outflow, 0));
  const totalNet = round2(totalInflow - totalOutflow);
  const avgMonthlyNet =
    months.length > 0 ? round2(totalNet / months.length) : 0;

  // 3. Forecast for the next `forecastMonths` calendar months.
  const forecast: ForecastMonth[] = [];
  let method = "flat average — insufficient history (< 2 months)";

  if (months.length > 0 && forecastMonths > 0) {
    const lastDataMonth = months[months.length - 1].month;

    // Base = mean of the last 3 data months (or all when fewer).
    const tail = months.slice(-3);
    const baseIn = tail.reduce((s, m) => s + m.inflow, 0) / tail.length;
    const baseOut = tail.reduce((s, m) => s + m.outflow, 0) / tail.length;

    // Least-squares slope over the full monthly net series (x = 0..n-1).
    const n = months.length;
    let slope = 0;
    if (n >= 2) {
      let sx = 0;
      let sy = 0;
      let sxy = 0;
      let sxx = 0;
      months.forEach((m, i) => {
        sx += i;
        sy += m.net;
        sxy += i * m.net;
        sxx += i * i;
      });
      const denom = n * sxx - sx * sx;
      slope = denom !== 0 ? (n * sxy - sx * sy) / denom : 0;
      // Clamp to ±25% of the average monthly outflow.
      const maxSlope = 0.25 * (totalOutflow / n);
      slope = Math.min(maxSlope, Math.max(-maxSlope, slope));
      method = "3-month moving average with clamped linear trend";
    }

    for (let k = 1; k <= forecastMonths; k++) {
      const drift = slope * k * 0.5;
      const projIn = round2(Math.max(0, baseIn + drift));
      const projOut = round2(Math.max(0, baseOut - drift));
      forecast.push({
        month: addMonths(lastDataMonth, k),
        projected_inflow: projIn,
        projected_outflow: projOut,
        projected_net: round2(projIn - projOut),
      });
    }
  }

  return {
    months,
    total_inflow: totalInflow,
    total_outflow: totalOutflow,
    total_net: totalNet,
    avg_monthly_net: avgMonthlyNet,
    forecast,
    method,
  };
}
