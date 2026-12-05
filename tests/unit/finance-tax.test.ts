/** Tests for the tax engine (src/lib/finance/tax.ts). */
import { describe, expect, it } from "vitest";
import { computeTaxPlan } from "@/lib/finance/tax";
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

const NOW_2026_12_04 = new Date("2026-12-04T00:00:00Z");

describe("computeTaxPlan", () => {
  it("sums business income and deductible spend into an exact set-aside", () => {
    const txns = [
      // Business income (non-transfer positives) = 50000.
      txn({ date: "2026-02-10", amount: 30000, sort: "business" }),
      txn({ date: "2026-03-05", amount: 20000, sort: "business" }),
      // Deductible business spend = 12000.
      txn({
        date: "2026-02-20",
        amount: -7000,
        sort: "business",
        deductible: true,
        deduction_category: "software",
      }),
      txn({
        date: "2026-03-15",
        amount: -5000,
        sort: "business",
        deductible: true,
        deduction_category: "home_office",
      }),
      // Noise: personal rows never count toward either side.
      txn({ date: "2026-01-31", amount: 4200, sort: "personal" }),
      txn({
        date: "2026-04-01",
        amount: -1500,
        sort: "personal",
        deductible: true, // ignored — deductible_total requires sort business
      }),
      // Noise: business spend not flagged deductible.
      txn({ date: "2026-04-02", amount: -900, sort: "business" }),
      // Noise: transfers excluded even when business + deductible.
      txn({ date: "2026-04-03", amount: 2500, sort: "business", is_transfer: true }),
      txn({
        date: "2026-04-04",
        amount: -800,
        sort: "business",
        deductible: true,
        is_transfer: true,
      }),
    ];
    const plan = computeTaxPlan(txns, {
      taxYear: 2026,
      rate: 0.25,
      now: NOW_2026_12_04,
    });

    expect(plan.tax_year).toBe(2026);
    expect(plan.suggested_rate).toBe(0.25);
    expect(plan.rate_band_low).toBe(0.2);
    expect(plan.rate_band_high).toBe(0.3);
    expect(plan.business_income).toBe(50000);
    expect(plan.deductible_total).toBe(12000);
    expect(plan.estimated_net_business_income).toBe(38000);
    expect(plan.set_aside_amount).toBe(9500);
    expect(plan.note).toBe(
      "Assumes a 25% effective rate covering self-employment + income tax " +
        "on net business income. Estimates only — confirm with your " +
        "accountant. Due dates landing on a weekend move to the next Monday; " +
        "federal holidays are not adjusted.",
    );
  });

  it("lists all four 2026 quarterlies in due-date order with signed day counts", () => {
    const plan = computeTaxPlan([], {
      taxYear: 2026,
      rate: 0.25,
      now: NOW_2026_12_04,
    });

    // All four 2026 due dates land on weekdays, so none shift.
    expect(plan.quarterly).toEqual([
      { label: "Q1 2026", due_date: "2026-04-15", days_away: -233, status: "past" },
      { label: "Q2 2026", due_date: "2026-06-15", days_away: -172, status: "past" },
      { label: "Q3 2026", due_date: "2026-09-15", days_away: -80, status: "past" },
      { label: "Q4 2026", due_date: "2027-01-15", days_away: 42, status: "upcoming" },
    ]);
  });

  it("counts whole days from the injected now to Q1 2027", () => {
    const plan = computeTaxPlan([], {
      taxYear: 2027,
      rate: 0.25,
      now: NOW_2026_12_04,
    });

    const q1 = plan.quarterly[0];
    expect(q1.label).toBe("Q1 2027");
    expect(q1.due_date).toBe("2027-04-15"); // Thursday — no shift
    expect(q1.days_away).toBe(132);
    expect(q1.status).toBe("upcoming");
  });

  it("shifts the Saturday Q1 2028 due date to the following Monday", () => {
    const plan = computeTaxPlan([], {
      taxYear: 2028,
      rate: 0.25,
      now: new Date("2028-01-01T00:00:00Z"),
    });

    // Apr 15 2028 is a Saturday → Q1 due Mon Apr 17. The other three due
    // dates (Thu Jun 15, Fri Sep 15, Mon Jan 15) need no shift.
    expect(plan.quarterly).toEqual([
      { label: "Q1 2028", due_date: "2028-04-17", days_away: 107, status: "upcoming" },
      { label: "Q2 2028", due_date: "2028-06-15", days_away: 166, status: "upcoming" },
      { label: "Q3 2028", due_date: "2028-09-15", days_away: 258, status: "upcoming" },
      { label: "Q4 2028", due_date: "2029-01-15", days_away: 380, status: "upcoming" },
    ]);
  });

  it("clamps the set-aside to zero when net business income is negative", () => {
    const txns = [
      txn({ date: "2026-02-10", amount: 1000, sort: "business" }),
      txn({
        date: "2026-03-01",
        amount: -4000,
        sort: "business",
        deductible: true,
      }),
    ];
    const plan = computeTaxPlan(txns, {
      taxYear: 2026,
      rate: 0.25,
      now: NOW_2026_12_04,
    });

    expect(plan.business_income).toBe(1000);
    expect(plan.deductible_total).toBe(4000);
    expect(plan.estimated_net_business_income).toBe(-3000);
    expect(plan.set_aside_amount).toBe(0);
  });

  it("returns all zeros but keeps the four quarterly dates for empty input", () => {
    const plan = computeTaxPlan([], {
      taxYear: 2026,
      rate: 0.3,
      now: NOW_2026_12_04,
    });

    expect(plan.business_income).toBe(0);
    expect(plan.deductible_total).toBe(0);
    expect(plan.estimated_net_business_income).toBe(0);
    expect(plan.set_aside_amount).toBe(0);
    expect(plan.quarterly.map((q) => q.label)).toEqual([
      "Q1 2026",
      "Q2 2026",
      "Q3 2026",
      "Q4 2026",
    ]);
    expect(plan.note).toContain("30%");
  });
});
