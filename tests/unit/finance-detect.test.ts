/**
 * Tests for the finance detection engine (subscriptions, duplicates,
 * unusual spending). Fixtures are built through FinanceTransactionSchema so
 * the engine is exercised against the real domain contract.
 */
import { describe, expect, it } from "vitest";
import {
  DetectionReportSchema,
  FinanceTransactionSchema,
  type FinanceTransaction,
} from "@/lib/models/finance";
import { detectPatterns, normalizeMerchant } from "@/lib/finance/detect";

function txn(
  date: string,
  amount: number,
  description: string,
  extra: Partial<FinanceTransaction> = {},
): FinanceTransaction {
  return FinanceTransactionSchema.parse({ date, amount, description, ...extra });
}

const OPTS = {
  duplicateWindowDays: 3,
  subscriptionMinOccurrences: 3,
  unusualRatio: 3,
};

/** Rich fixture: subs, a duplicate pair, an outlier, transfers, income. */
function buildFixture(): FinanceTransaction[] {
  return [
    // NETFLIX: 3 equal monthly charges (30-day gaps) -> subscription.
    txn("2025-01-15", -15.49, "NETFLIX.COM 866-579-7172 CA"),
    txn("2025-02-14", -15.49, "NETFLIX.COM 866-579-7172 CA"),
    txn("2025-03-16", -15.49, "NETFLIX.COM 866-579-7172 CA"),
    // SPOTIFY: 4 equal charges -> subscription with confidence 1.0.
    txn("2025-01-05", -9.99, "SPOTIFY USA"),
    txn("2025-02-04", -9.99, "SPOTIFY USA"),
    txn("2025-03-06", -9.99, "SPOTIFY USA"),
    txn("2025-04-05", -9.99, "SPOTIFY USA"),
    // DISNEY: near-equal amounts (within 5%) -> subscription, 0.8 confidence.
    txn("2025-01-10", -15.49, "DISNEY BUNDLE 5678"),
    txn("2025-02-09", -15.49, "DISNEY BUNDLE 5678"),
    txn("2025-03-11", -15.99, "DISNEY BUNDLE 5678"),
    // HULU: only 2 occurrences -> below subscriptionMinOccurrences.
    txn("2025-02-01", -12.99, "HULU SUBSCRIPTION"),
    txn("2025-03-03", -12.99, "HULU SUBSCRIPTION"),
    // Coffee: two $42.50 charges 1 day apart -> duplicate.
    txn("2025-03-10", -42.5, "SQ *COFFEE SHOP #123"),
    txn("2025-03-11", -42.5, "SQ *COFFEE SHOP #123"),
    // BIGSPEND: 3 x $60 history, then one $2400 outlier -> unusual.
    txn("2025-01-05", -60, "BIGSPEND SUPPLIES"),
    txn("2025-02-05", -60, "BIGSPEND SUPPLIES"),
    txn("2025-03-05", -60, "BIGSPEND SUPPLIES"),
    txn("2025-04-10", -2400, "BIGSPEND SUPPLIES"),
    // Own-account transfer: never analyzed.
    txn("2025-01-20", -2400, "CREDIT CARD PAYMENT ACH", { is_transfer: true }),
    // Income: positive, never analyzed.
    txn("2025-01-31", 5000, "ACME PAYROLL DIRECT DEP"),
  ];
}

describe("normalizeMerchant", () => {
  it("strips phone numbers, state codes, and caps tokens", () => {
    expect(normalizeMerchant("NETFLIX.COM 866-579-7172 CA")).toBe("netflix.com");
  });

  it("strips reference numbers and punctuation noise", () => {
    expect(normalizeMerchant("SQ *COFFEE SHOP #123")).toBe("sq coffee shop");
    expect(normalizeMerchant("SQ *COFFEE SHOP #123")).not.toContain("#");
  });

  it("strips date fragments and standalone digit runs", () => {
    expect(normalizeMerchant("AMAZON MKTPLACE 01/15")).toBe("amazon mktplace");
    expect(normalizeMerchant("STARBUCKS STORE 12345")).toBe("starbucks store");
    expect(normalizeMerchant("UBER TRIP 123456789")).toBe("uber trip");
  });

  it("lowercases, collapses whitespace, keeps at most 3 tokens", () => {
    expect(normalizeMerchant("  THE   COFFEE   BEAN   COMPANY ")).toBe(
      "the coffee bean",
    );
  });
});

describe("detectPatterns — subscriptions", () => {
  it("finds the netflix subscription with a ~30 day cadence", () => {
    const report = detectPatterns(buildFixture(), OPTS);
    const netflix = report.subscriptions.find((s) =>
      s.merchant.startsWith("netflix"),
    );
    expect(netflix).toBeDefined();
    expect(netflix!.merchant).toBe("netflix.com");
    expect(netflix!.occurrences).toBe(3);
    expect(netflix!.monthly_amount).toBe(15.49);
    expect(netflix!.cadence_days).toBe(30);
    expect(netflix!.total_spent).toBeCloseTo(46.47, 2);
    expect(netflix!.first_date).toBe("2025-01-15");
    expect(netflix!.last_date).toBe("2025-03-16");
    expect(netflix!.txn_ids).toHaveLength(3);
  });

  it("gives confidence 1.0 for equal-amount, perfectly regular charges", () => {
    const report = detectPatterns(buildFixture(), OPTS);
    const spotify = report.subscriptions.find((s) =>
      s.merchant.startsWith("spotify"),
    );
    expect(spotify).toBeDefined();
    expect(spotify!.occurrences).toBe(4);
    expect(spotify!.confidence).toBe(1.0);
    expect(spotify!.monthly_amount).toBe(9.99);
    // Near-equal amounts break the all-equal bonus but keep the regular-gap bonus.
    const disney = report.subscriptions.find((s) =>
      s.merchant.startsWith("disney"),
    );
    expect(disney!.confidence).toBe(0.8);
  });

  it("does not flag a 2-occurrence group below subscriptionMinOccurrences", () => {
    const report = detectPatterns(buildFixture(), OPTS);
    expect(
      report.subscriptions.some((s) => s.merchant.includes("hulu")),
    ).toBe(false);
  });

  it("estimates monthly_subscription_total from cadence", () => {
    const report = detectPatterns(buildFixture(), OPTS);
    // All three subs bill monthly (>10 day cadence): 15.49 + 9.99 + 15.49.
    expect(report.monthly_subscription_total).toBeCloseTo(40.97, 2);
  });

  it("boosts weekly cadences by 4.33 in the monthly estimate", () => {
    const txns = [
      txn("2025-01-01", -10, "WEEKLY BOX"),
      txn("2025-01-08", -10, "WEEKLY BOX"),
      txn("2025-01-15", -10, "WEEKLY BOX"),
      txn("2025-01-22", -10, "WEEKLY BOX"),
    ];
    const report = detectPatterns(txns, OPTS);
    expect(report.subscriptions).toHaveLength(1);
    expect(report.subscriptions[0].cadence_days).toBe(7);
    expect(report.monthly_subscription_total).toBeCloseTo(10 * 4.33, 2);
  });

  it("rejects a group whose amounts drift beyond 5% of the median", () => {
    const txns = [
      txn("2025-01-01", -20, "VARIABLE SVCS"),
      txn("2025-02-01", -20, "VARIABLE SVCS"),
      txn("2025-03-01", -40, "VARIABLE SVCS"),
    ];
    const report = detectPatterns(txns, OPTS);
    expect(report.subscriptions).toHaveLength(0);
  });
});

describe("detectPatterns — duplicates", () => {
  it("flags two equal charges one day apart", () => {
    const report = detectPatterns(buildFixture(), OPTS);
    expect(report.duplicates).toHaveLength(1);
    const dup = report.duplicates[0];
    expect(dup.merchant).toBe("sq coffee shop");
    expect(dup.amount).toBe(42.5);
    expect(dup.days_apart).toBe(1);
    expect(dup.confidence).toBe(0.85);
    expect(dup.txn_ids).toHaveLength(2);
    expect(dup.reason).toBe(
      "Two charges of $42.50 at sq coffee shop within 1 day",
    );
  });

  it("gives 0.95 confidence to same-day doubles", () => {
    const txns = [
      txn("2025-03-01", -80, "WALMART.COM 800-925-6278 AR"),
      txn("2025-03-01", -80, "WALMART.COM 800-925-6278 AR"),
    ];
    const report = detectPatterns(txns, OPTS);
    expect(report.duplicates).toHaveLength(1);
    expect(report.duplicates[0].confidence).toBe(0.95);
    expect(report.duplicates[0].days_apart).toBe(0);
    expect(report.duplicates[0].merchant).toBe("walmart.com");
  });

  it("chain-merges A~B~C into one finding spanning the window", () => {
    const txns = [
      txn("2025-03-10", -42.5, "SQ *COFFEE SHOP #456"),
      txn("2025-03-11", -42.5, "SQ *COFFEE SHOP #456"),
      txn("2025-03-12", -42.5, "SQ *COFFEE SHOP #456"),
    ];
    const report = detectPatterns(txns, OPTS);
    expect(report.duplicates).toHaveLength(1);
    const dup = report.duplicates[0];
    expect(dup.txn_ids).toHaveLength(3);
    expect(dup.days_apart).toBe(2);
    // Weakest edge in the chain (2 days apart) sets the confidence.
    expect(dup.confidence).toBe(0.7);
    expect(dup.reason).toBe(
      "3 charges of $42.50 at sq coffee shop within 2 days",
    );
  });

  it("ignores pairs outside the duplicate window", () => {
    const txns = [
      txn("2025-03-01", -42.5, "SQ *COFFEE SHOP #789"),
      txn("2025-03-09", -42.5, "SQ *COFFEE SHOP #789"),
    ];
    const report = detectPatterns(txns, OPTS);
    expect(report.duplicates).toHaveLength(0);
  });
});

describe("detectPatterns — unusual", () => {
  it("flags a charge far above the merchant median", () => {
    const report = detectPatterns(buildFixture(), OPTS);
    expect(report.unusual).toHaveLength(1);
    const finding = report.unusual[0];
    expect(finding.amount).toBe(2400);
    expect(finding.typical_amount).toBe(60);
    expect(finding.ratio).toBe(40);
    expect(finding.merchant).toBe("bigspend supplies");
    expect(finding.reason).toBe("40.0\u00d7 the usual $60.00 at this merchant");
  });

  it("flags a large first-time charge against the overall median", () => {
    const txns = [
      txn("2025-03-01", -25, "WHOLE FOODS MARKET"),
      txn("2025-03-08", -25, "WHOLE FOODS MARKET"),
      txn("2025-03-15", -2000, "LUXURY WIDGETS LTD"),
    ];
    const report = detectPatterns(txns, OPTS);
    expect(report.unusual).toHaveLength(1);
    const finding = report.unusual[0];
    expect(finding.merchant).toBe("luxury widgets ltd");
    expect(finding.amount).toBe(2000);
    expect(finding.typical_amount).toBe(25);
    expect(finding.ratio).toBe(80);
    expect(finding.reason).toBe("large first-time charge vs your $25.00 typical");
  });

  it("never flags transfers or income", () => {
    const fixture = buildFixture();
    const report = detectPatterns(fixture, OPTS);
    const untouched = new Set(
      fixture
        .filter((t) => t.is_transfer || t.amount > 0)
        .map((t) => t.id),
    );
    for (const sub of report.subscriptions) {
      for (const id of sub.txn_ids) expect(untouched.has(id)).toBe(false);
    }
    for (const dup of report.duplicates) {
      for (const id of dup.txn_ids) expect(untouched.has(id)).toBe(false);
    }
    for (const u of report.unusual) {
      expect(untouched.has(u.txn_id)).toBe(false);
    }
    // The -2400 transfer would otherwise look unusual next to the $60 history.
    expect(report.unusual).toHaveLength(1);
  });
});

describe("detectPatterns — contract", () => {
  it("returns an empty report when there are no charges", () => {
    const report = detectPatterns([], OPTS);
    expect(report.subscriptions).toEqual([]);
    expect(report.duplicates).toEqual([]);
    expect(report.unusual).toEqual([]);
    expect(report.monthly_subscription_total).toBe(0);
  });

  it("produces a report that satisfies DetectionReportSchema", () => {
    const report = detectPatterns(buildFixture(), OPTS);
    expect(() => DetectionReportSchema.parse(report)).not.toThrow();
  });
});
