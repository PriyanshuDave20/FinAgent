/** Direct unit coverage for the ported scoring function (highest-risk port). */
import { describe, expect, it } from "vitest";
import {
  calculateMatchScore,
  scoreToConfidence,
} from "@/lib/agent/nodes/match-transactions";
import {
  BankTransactionSchema,
  ERPEntrySchema,
  type MatchRule,
} from "@/lib/models/reconciliation";

function rule(weights: Record<string, number>, threshold = 0.5): MatchRule {
  return {
    id: "rule-1",
    name: "test",
    description: "test",
    field_weights: weights,
    threshold,
    enabled: true,
  };
}

function txn(overrides: Partial<Record<string, unknown>> = {}) {
  return BankTransactionSchema.parse({
    date: "2024-01-15",
    amount: 100.0,
    description: "office rent payment",
    ...overrides,
  });
}

function erp(overrides: Partial<Record<string, unknown>> = {}) {
  return ERPEntrySchema.parse({
    date: "2024-01-15",
    amount: 100.0,
    description: "office rent payment",
    ...overrides,
  });
}

describe("calculateMatchScore", () => {
  it("amount tiers: exact, within a cent, within a dollar, otherwise zero", () => {
    const r = rule({ amount: 1.0 });
    expect(calculateMatchScore(txn(), erp(), r)[0]).toBe(1.0);
    expect(calculateMatchScore(txn(), erp({ amount: 100.005 }), r)[0]).toBe(0.95);
    expect(calculateMatchScore(txn(), erp({ amount: 100.5 }), r)[0]).toBe(0.7);
    expect(calculateMatchScore(txn(), erp({ amount: 250.0 }), r)[0]).toBe(0.0);
  });

  it("date tiers: same day, 1 day, 3 days, beyond", () => {
    const r = rule({ date: 1.0 });
    expect(calculateMatchScore(txn(), erp(), r)[0]).toBe(1.0);
    expect(calculateMatchScore(txn(), erp({ date: "2024-01-16" }), r)[0]).toBe(0.8);
    expect(calculateMatchScore(txn(), erp({ date: "2024-01-18" }), r)[0]).toBe(0.5);
    expect(calculateMatchScore(txn(), erp({ date: "2024-01-25" }), r)[0]).toBe(0.0);
  });

  it("reference: equality, substring, mismatch, missing side", () => {
    const r = rule({ reference: 1.0 });
    expect(
      calculateMatchScore(txn({ reference: "REF1" }), erp({ reference: "REF1" }), r)[0],
    ).toBe(1.0);
    expect(
      calculateMatchScore(txn({ reference: "REF1-X" }), erp({ reference: "REF1" }), r)[0],
    ).toBe(0.7);
    expect(
      calculateMatchScore(txn({ reference: "AAA" }), erp({ reference: "BBB" }), r)[0],
    ).toBe(0.0);
    // missing side on either record scores 0 and flags unmatched
    const [score, matched, unmatched] = calculateMatchScore(txn(), erp({ reference: "REF1" }), r);
    expect(score).toBe(0.0);
    expect(matched).toEqual([]);
    expect(unmatched).toContain("reference");
  });

  it("counterparty is case-insensitive with substring support", () => {
    const r = rule({ counterparty: 1.0 });
    expect(
      calculateMatchScore(txn({ counterparty: "Acme" }), erp({ counterparty: "acme" }), r)[0],
    ).toBe(1.0);
    expect(
      calculateMatchScore(txn({ counterparty: "Acme Corp" }), erp({ counterparty: "acme" }), r)[0],
    ).toBe(0.7);
  });

  it("description uses word-level Jaccard", () => {
    const r = rule({ description: 1.0 });
    // identical → 1.0
    expect(calculateMatchScore(txn(), erp(), r)[0]).toBe(1.0);
    // {"office","rent","payment"} vs {"office","rent","payment","fee"} → 3/4
    expect(calculateMatchScore(txn(), erp({ description: "office rent payment fee" }), r)[0]).toBeCloseTo(0.75, 6);
    // disjoint → 0.0
    expect(calculateMatchScore(txn({ description: "alpha beta" }), erp({ description: "gamma delta" }), r)[0]).toBe(0.0);
  });

  it("weights fields and returns 0 when total weight is zero", () => {
    const r = rule({ amount: 0.4, date: 0.3, reference: 0.2, counterparty: 0.1 });
    const [score, matched] = calculateMatchScore(
      txn({ reference: "R", counterparty: "C" }),
      erp({ reference: "R", counterparty: "C" }),
      r,
    );
    expect(score).toBeCloseTo(1.0, 6);
    expect(matched).toEqual(["amount", "date", "reference", "counterparty"]);
    expect(calculateMatchScore(txn(), erp(), rule({}))[0]).toBe(0.0);
  });

  it("flags amount_exact / date_exact in unmatched", () => {
    const r = rule({ amount: 0.5, date: 0.5 });
    const [, , unmatched] = calculateMatchScore(
      txn(),
      erp({ amount: 100.5, date: "2024-01-16" }),
      r,
    );
    expect(unmatched).toContain("amount_exact");
    expect(unmatched).toContain("date_exact");
  });
});

describe("scoreToConfidence", () => {
  it("maps tiers exactly like the Python version", () => {
    expect(scoreToConfidence(0.96)).toBe("high");
    expect(scoreToConfidence(0.95)).toBe("high");
    expect(scoreToConfidence(0.9)).toBe("medium");
    expect(scoreToConfidence(0.85)).toBe("medium");
    expect(scoreToConfidence(0.75)).toBe("low");
    expect(scoreToConfidence(0.5)).toBe("no_match");
  });
});
