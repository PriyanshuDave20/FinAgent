/** Tests for the deterministic cash-flow engine (src/lib/finance/cashflow.ts). */
import { describe, expect, it } from "vitest";
import { computeCashFlow } from "@/lib/finance/cashflow";
import {
  FinanceTransactionSchema,
  type FinanceTransaction,
} from "@/lib/models/finance";

/** Build a fully-defaulted FinanceTransaction fixture. */
function txn(
  overrides: Partial<FinanceTransaction> & { date: string; amount: number },
): FinanceTransaction {
  return FinanceTransactionSchema.parse({ description: "test", ...overrides });
}

describe("computeCashFlow", () => {
  it("buckets three consecutive months with exact rows and totals", () => {
    // Deliberately out of chronological order to prove ascending sort.
    const txns = [
      txn({ date: "2025-03-02", amount: 1200 }),
      txn({ date: "2025-01-05", amount: 1000 }),
      txn({ date: "2025-03-15", amount: -300.75 }),
      txn({ date: "2025-02-03", amount: 1000 }),
      txn({ date: "2025-01-12", amount: -400 }),
      txn({ date: "2025-03-28", amount: -99.25 }),
      txn({ date: "2025-02-18", amount: -250.5 }),
      txn({ date: "2025-01-20", amount: -100.25 }),
    ];
    const summary = computeCashFlow(txns, { forecastMonths: 2 });

    expect(summary.months).toEqual([
      { month: "2025-01", inflow: 1000, outflow: 500.25, net: 499.75, txn_count: 3 },
      { month: "2025-02", inflow: 1000, outflow: 250.5, net: 749.5, txn_count: 2 },
      { month: "2025-03", inflow: 1200, outflow: 400, net: 800, txn_count: 3 },
    ]);
    expect(summary.total_inflow).toBe(3200);
    expect(summary.total_outflow).toBe(1150.75);
    expect(summary.total_net).toBe(2049.25);
    expect(summary.avg_monthly_net).toBe(683.08);

    // Forecast: base = mean of last 3 months (3200/3 in, 1150.75/3 out);
    // raw net slope 150.125 clamps to 25% of avg outflow = 95.895833...
    expect(summary.method).toBe(
      "3-month moving average with clamped linear trend",
    );
    expect(summary.forecast).toEqual([
      { month: "2025-04", projected_inflow: 1114.61, projected_outflow: 335.64, projected_net: 778.97 },
      { month: "2025-05", projected_inflow: 1162.56, projected_outflow: 287.69, projected_net: 874.87 },
    ]);
  });

  it("fills a gap month with zeros between Jan and Mar data", () => {
    const txns = [
      txn({ date: "2025-01-10", amount: 500 }),
      txn({ date: "2025-01-15", amount: -100 }),
      txn({ date: "2025-03-03", amount: 300 }),
      txn({ date: "2025-03-09", amount: -50 }),
    ];
    const summary = computeCashFlow(txns, { forecastMonths: 3 });

    expect(summary.months).toEqual([
      { month: "2025-01", inflow: 500, outflow: 100, net: 400, txn_count: 2 },
      { month: "2025-02", inflow: 0, outflow: 0, net: 0, txn_count: 0 },
      { month: "2025-03", inflow: 300, outflow: 50, net: 250, txn_count: 2 },
    ]);
    expect(summary.total_inflow).toBe(800);
    expect(summary.total_outflow).toBe(150);
    expect(summary.total_net).toBe(650);
    expect(summary.avg_monthly_net).toBe(216.67);

    // Slope -75 clamps to -12.5 (25% of avg outflow 50); base uses all 3 months.
    expect(summary.forecast.map((f) => f.month)).toEqual([
      "2025-04",
      "2025-05",
      "2025-06",
    ]);
    expect(summary.forecast).toEqual([
      { month: "2025-04", projected_inflow: 260.42, projected_outflow: 56.25, projected_net: 204.17 },
      { month: "2025-05", projected_inflow: 254.17, projected_outflow: 62.5, projected_net: 191.67 },
      { month: "2025-06", projected_inflow: 247.92, projected_outflow: 68.75, projected_net: 179.17 },
    ]);
  });

  it("excludes transfers from every number", () => {
    const txns = [
      txn({ date: "2025-01-10", amount: 1000 }),
      txn({ date: "2025-01-12", amount: -200 }),
      // Money moving between own accounts — must not count.
      txn({ date: "2025-01-14", amount: 500, is_transfer: true }),
      txn({ date: "2025-01-15", amount: -300, is_transfer: true }),
    ];
    const summary = computeCashFlow(txns, { forecastMonths: 1 });

    expect(summary.months).toEqual([
      { month: "2025-01", inflow: 1000, outflow: 200, net: 800, txn_count: 2 },
    ]);
    expect(summary.total_inflow).toBe(1000);
    expect(summary.total_outflow).toBe(200);
    expect(summary.total_net).toBe(800);

    // Single data month → flat projection with the insufficient-history note.
    expect(summary.method).toBe(
      "flat average — insufficient history (< 2 months)",
    );
    expect(summary.forecast).toEqual([
      { month: "2025-02", projected_inflow: 1000, projected_outflow: 200, projected_net: 800 },
    ]);
  });

  it("labels forecast months across the year rollover", () => {
    const txns = [
      txn({ date: "2025-10-08", amount: 800 }),
      txn({ date: "2025-10-20", amount: -300 }),
      txn({ date: "2025-11-05", amount: 900 }),
      txn({ date: "2025-11-25", amount: -500 }),
    ];
    const summary = computeCashFlow(txns, { forecastMonths: 3 });

    // Last data month 2025-11 → Dec, then Jan/Feb of the next year.
    expect(summary.forecast.map((f) => f.month)).toEqual([
      "2025-12",
      "2026-01",
      "2026-02",
    ]);
    // Slope -100 sits exactly on the clamp (25% of avg outflow 400).
    expect(summary.forecast).toEqual([
      { month: "2025-12", projected_inflow: 800, projected_outflow: 450, projected_net: 350 },
      { month: "2026-01", projected_inflow: 750, projected_outflow: 500, projected_net: 250 },
      { month: "2026-02", projected_inflow: 700, projected_outflow: 550, projected_net: 150 },
    ]);
  });

  it("clamps a wildly increasing burn to ±25% of avg monthly outflow", () => {
    // Outflow doubling every month: raw least-squares slope is -36, but the
    // clamp (0.25 * 310/5 = 15.5) must keep the projection on a short leash.
    const txns = [
      txn({ date: "2025-01-10", amount: -10 }),
      txn({ date: "2025-02-10", amount: -20 }),
      txn({ date: "2025-03-10", amount: -40 }),
      txn({ date: "2025-04-10", amount: -80 }),
      txn({ date: "2025-05-10", amount: -160 }),
    ];
    const summary = computeCashFlow(txns, { forecastMonths: 3 });

    expect(summary.months.map((m) => m.outflow)).toEqual([10, 20, 40, 80, 160]);
    expect(summary.total_outflow).toBe(310);
    expect(summary.avg_monthly_net).toBe(-62);

    const baseOut = 280 / 3; // mean of the last 3 data months
    const clampedSlope = 15.5;
    const maxStep = (clampedSlope * 0.5); // per-month growth ceiling
    expect(summary.forecast).toEqual([
      { month: "2025-06", projected_inflow: 0, projected_outflow: 101.08, projected_net: -101.08 },
      { month: "2025-07", projected_inflow: 0, projected_outflow: 108.83, projected_net: -108.83 },
      { month: "2025-08", projected_inflow: 0, projected_outflow: 116.58, projected_net: -116.58 },
    ]);
    // Bound assertion: each projected outflow stays within the clamp envelope.
    summary.forecast.forEach((f, i) => {
      const k = i + 1;
      expect(f.projected_outflow).toBeLessThanOrEqual(
        baseOut + clampedSlope * k * 0.5 + 0.01,
      );
      expect(f.projected_outflow - baseOut).toBeLessThanOrEqual(
        maxStep * k + 0.01,
      );
    });
  });

  it("returns a zeroed summary with the flat method for empty input", () => {
    const summary = computeCashFlow([], { forecastMonths: 4 });

    expect(summary.months).toEqual([]);
    expect(summary.total_inflow).toBe(0);
    expect(summary.total_outflow).toBe(0);
    expect(summary.total_net).toBe(0);
    expect(summary.avg_monthly_net).toBe(0);
    expect(summary.forecast).toEqual([]);
    expect(summary.method).toBe(
      "flat average — insufficient history (< 2 months)",
    );
  });
});
