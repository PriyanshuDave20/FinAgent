/** Tests for the year-end export builders (src/lib/finance/package.ts). */
import { describe, expect, it } from "vitest";
import {
  buildDeductionsCsv,
  buildPackageFiles,
  buildSummaryJson,
  buildTransactionsCsv,
  type PackageInput,
} from "@/lib/finance/package";
import {
  CashFlowSummarySchema,
  DetectionReportSchema,
  FinanceJobSchema,
  FinanceTransactionSchema,
  PackageFileNames,
  TaxPlanSchema,
  type FinanceTransaction,
} from "@/lib/models/finance";

/** Build a fully-defaulted FinanceTransaction fixture. */
function txn(
  overrides: Partial<FinanceTransaction> & { date: string; amount: number },
): FinanceTransaction {
  return FinanceTransactionSchema.parse({ description: "test", ...overrides });
}

/**
 * Minimal quote-aware CSV parser (RFC 4180): commas/newlines inside double
 * quotes are field content; "" inside quotes is a literal quote. Used to
 * prove escaped fields round-trip.
 */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const GENERATED_AT = "2025-12-04T00:00:00.000Z";

/** Shared fixture set covering sorts, transfers, deductibility, merchants. */
function baseTxns(): FinanceTransaction[] {
  return [
    txn({
      date: "2025-01-05",
      amount: -150,
      description: "AWS CLOUD SERVICES",
      sort: "business",
      sort_confidence: 0.95,
      deductible: true,
      deduction_category: "software",
      deduction_note: "Cloud hosting",
      category: "Cloud/Hosting",
    }),
    txn({
      date: "2025-01-10",
      amount: 2500,
      description: "ACME CORP PAYMENT",
      sort: "business",
      sort_confidence: 0.9,
    }),
    txn({
      date: "2025-02-01",
      amount: -49.99,
      description: 'Figma, "Pro" plan',
      sort: "business",
      sort_confidence: 0.9,
      deductible: true,
      deduction_category: "software",
      deduction_note: 'Design "tool", yearly',
    }),
    txn({
      date: "2025-02-03",
      amount: -19.99,
      description: "NETFLIX.COM",
      sort: "personal",
    }),
    txn({
      date: "2025-02-15",
      amount: -500,
      description: "CC PAYMENT THANK YOU",
      sort: "business",
      is_transfer: true,
    }),
    txn({
      date: "2025-03-02",
      amount: -120,
      description: "HOME DEPOT #4713",
      sort: "personal",
      deductible: true,
      deduction_category: "home_office",
      deduction_note: "Desk lamp",
    }),
    txn({
      date: "2025-03-10",
      amount: -85.4,
      description: "AWS CLOUD SERVICES",
      sort: "business",
      sort_confidence: 0.95,
      deductible: true,
      deduction_category: "software",
      deduction_note: "Cloud hosting",
      category: "Cloud/Hosting",
    }),
    txn({
      date: "2025-01-02",
      amount: 300,
      description: "VENMO CASHOUT",
      sort: "personal",
    }),
    txn({
      date: "2025-04-01",
      amount: 120.5,
      description: "STRIPE PAYOUT",
      sort: "business",
      sort_confidence: 0.9,
    }),
  ];
}

function baseInput(): PackageInput {
  return {
    job: FinanceJobSchema.parse({
      name: "2025 Year-End",
      tax_year: 2025,
      statement_kind: "bank",
    }),
    txns: baseTxns(),
    detection: DetectionReportSchema.parse({
      subscriptions: [
        {
          merchant: "AWS CLOUD SERVICES",
          monthly_amount: 117.7,
          occurrences: 2,
          first_date: "2025-01-05",
          last_date: "2025-03-10",
          cadence_days: 34,
          confidence: 0.9,
          total_spent: 235.4,
        },
      ],
      duplicates: [
        {
          merchant: "AWS CLOUD SERVICES",
          amount: -150,
          days_apart: 0,
          confidence: 0.85,
          txn_ids: ["a", "b"],
        },
      ],
      unusual: [
        { merchant: "X", txn_id: "t1", amount: -900, typical_amount: -90, ratio: 10 },
        { merchant: "Y", txn_id: "t2", amount: -800, typical_amount: -80, ratio: 10 },
      ],
      monthly_subscription_total: 117.7,
    }),
    cashflow: CashFlowSummarySchema.parse({
      total_inflow: 2920.5,
      total_outflow: 425.38,
      total_net: 2495.12,
      avg_monthly_net: 831.71,
    }),
    taxPlan: TaxPlanSchema.parse({
      tax_year: 2025,
      suggested_rate: 0.25,
      rate_band_low: 0.2,
      rate_band_high: 0.3,
      business_income: 2620.5,
      deductible_total: 285.39,
      estimated_net_business_income: 2335.11,
      set_aside_amount: 583.78,
      quarterly: [
        { label: "Q4 2024", due_date: "2025-01-15", days_away: -320, status: "past" },
        { label: "Q2 2025", due_date: "2025-06-16", days_away: 70, status: "upcoming" },
        { label: "Q1 2025", due_date: "2025-04-15", days_away: 10, status: "upcoming" },
      ],
    }),
    generatedAt: GENERATED_AT,
  };
}

describe("buildTransactionsCsv", () => {
  it("writes the exact header, one row per txn, sorted by date then description", () => {
    const csv = buildTransactionsCsv(baseTxns());
    const lines = csv.split("\n");
    expect(lines[0]).toBe(
      "date,amount,description,category,sort,statement_kind,deductible,deduction_category,is_transfer",
    );
    expect(lines).toHaveLength(1 + baseTxns().length);
    const dates = lines.slice(1).map((l) => l.split(",")[0]);
    expect(dates).toEqual([
      "2025-01-02",
      "2025-01-05",
      "2025-01-10",
      "2025-02-01",
      "2025-02-03",
      "2025-02-15",
      "2025-03-02",
      "2025-03-10",
      "2025-04-01",
    ]);
    // Same-date rows would fall back to description order (tiebreak).
    const tied = buildTransactionsCsv([
      txn({ date: "2025-01-01", amount: -1, description: "ZZZ" }),
      txn({ date: "2025-01-01", amount: -2, description: "AAA" }),
    ]);
    expect(tied.split("\n")[1].split(",")[2]).toBe("AAA");
    expect(tied.split("\n")[2].split(",")[2]).toBe("ZZZ");
  });

  it("formats amounts as plain 2dp signed numbers and booleans as true/false", () => {
    const csv = buildTransactionsCsv([
      txn({ date: "2025-01-01", amount: -150, description: "A" }),
      txn({ date: "2025-01-02", amount: 2500, description: "B" }),
      txn({ date: "2025-01-03", amount: 120.5, description: "C" }),
      txn({
        date: "2025-01-04",
        amount: -500,
        description: "D",
        is_transfer: true,
      }),
    ]);
    const rows = parseCsv(csv);
    expect(rows[1].slice(0, 3)).toEqual(["2025-01-01", "-150.00", "A"]);
    expect(rows[2].slice(0, 3)).toEqual(["2025-01-02", "2500.00", "B"]);
    expect(rows[3].slice(0, 3)).toEqual(["2025-01-03", "120.50", "C"]);
    expect(rows[4].slice(6, 9)).toEqual(["false", "", "true"]);
    expect(rows[1].slice(6, 9)).toEqual(["false", "", "false"]);
  });

  it("escapes commas and quotes so fields round-trip through a real parse", () => {
    const csv = buildTransactionsCsv([
      txn({
        date: "2025-02-01",
        amount: -49.99,
        description: 'Figma, "Pro" plan',
      }),
    ]);
    // Raw line must be quoted with doubled quotes.
    expect(csv.split("\n")[1]).toBe(
      '2025-02-01,-49.99,"Figma, ""Pro"" plan",Uncategorized,unresolved,bank,false,,false',
    );
    const rows = parseCsv(csv);
    expect(rows).toHaveLength(2);
    expect(rows[1][2]).toBe('Figma, "Pro" plan');
  });

  it("escapes embedded newlines and null categories as empty fields", () => {
    const csv = buildTransactionsCsv([
      txn({
        date: "2025-01-01",
        amount: -10,
        description: "line1\nline2",
        deduction_category: null,
      }),
    ]);
    const rows = parseCsv(csv);
    expect(rows).toHaveLength(2); // embedded \n does not split the row
    expect(rows[1][2]).toBe("line1\nline2");
    expect(rows[1][7]).toBe(""); // null deduction_category → empty field
  });
});

describe("buildDeductionsCsv", () => {
  it("has the exact header and only deductible rows sorted by date", () => {
    const csv = buildDeductionsCsv(baseTxns());
    expect(csv).toBe(
      [
        "date,amount,description,deduction_category,deduction_note",
        "2025-01-05,-150.00,AWS CLOUD SERVICES,software,Cloud hosting",
        '2025-02-01,-49.99,"Figma, ""Pro"" plan",software,"Design ""tool"", yearly"',
        "2025-03-02,-120.00,HOME DEPOT #4713,home_office,Desk lamp",
        "2025-03-10,-85.40,AWS CLOUD SERVICES,software,Cloud hosting",
      ].join("\n"),
    );
  });

  it("writes null category/note as empty fields", () => {
    const csv = buildDeductionsCsv([
      txn({
        date: "2025-01-20",
        amount: -30,
        description: "OFFICE SNACKS",
        deductible: true,
      }),
    ]);
    expect(csv).toBe(
      "date,amount,description,deduction_category,deduction_note\n2025-01-20,-30.00,OFFICE SNACKS,,",
    );
  });

  it("includes deductible rows of any sort and excludes non-deductible ones", () => {
    const rows = parseCsv(buildDeductionsCsv(baseTxns())).slice(1);
    const descs = rows.map((r) => r[2]);
    expect(descs).toContain("HOME DEPOT #4713"); // personal sort, deductible
    expect(descs).not.toContain("NETFLIX.COM"); // personal, not deductible
    expect(descs).not.toContain("CC PAYMENT THANK YOU"); // transfer
    expect(descs).not.toContain("ACME CORP PAYMENT"); // income
    expect(rows.every((r) => !r[2].includes("Netflix"))).toBe(true);
  });

  it("returns header only when nothing is deductible", () => {
    const csv = buildDeductionsCsv([
      txn({ date: "2025-01-01", amount: -20, description: "NETFLIX.COM" }),
    ]);
    expect(csv).toBe("date,amount,description,deduction_category,deduction_note");
  });
});

describe("buildSummaryJson", () => {
  it("parses and carries job meta + generated_at", () => {
    const parsed = JSON.parse(buildSummaryJson(baseInput()));
    expect(parsed.job).toEqual({
      name: "2025 Year-End",
      tax_year: 2025,
      statement_kind: "bank",
    });
    expect(parsed.generated_at).toBe(GENERATED_AT);
  });

  it("recounts txns by sort with transfers counted separately", () => {
    const parsed = JSON.parse(buildSummaryJson(baseInput()));
    expect(parsed.txn_counts).toEqual({
      business: 6,
      personal: 3,
      unresolved: 0,
      transfers: 1,
    });
  });

  it("recomputes business_income and business-only deductible_total from txns", () => {
    const parsed = JSON.parse(buildSummaryJson(baseInput()));
    // Business non-transfer income: 2500 + 120.50 (transfer -500 excluded).
    expect(parsed.business_income).toBe(2620.5);
    // Business deductible charges: 150 + 49.99 + 85.40; the personal
    // deductible 120 (HOME DEPOT) must NOT be included.
    expect(parsed.deductible_total).toBe(285.39);
  });

  it("surfaces detection counts and cashflow totals", () => {
    const parsed = JSON.parse(buildSummaryJson(baseInput()));
    expect(parsed.subscription_count).toBe(1);
    expect(parsed.monthly_subscription_total).toBe(117.7);
    expect(parsed.duplicate_count).toBe(1);
    expect(parsed.unusual_count).toBe(2);
    expect(parsed.cashflow).toEqual({
      total_in: 2920.5,
      total_out: 425.38,
      net: 2495.12,
      avg_monthly_net: 831.71,
    });
  });

  it("summarizes the tax plan with the earliest upcoming quarterly payment", () => {
    const parsed = JSON.parse(buildSummaryJson(baseInput()));
    expect(parsed.tax_plan).toEqual({
      suggested_rate: 0.25,
      set_aside_amount: 583.78,
      next_quarterly_payment: { label: "Q1 2025", due_date: "2025-04-15" },
    });
  });

  it("returns tax_plan null when there is no plan", () => {
    const parsed = JSON.parse(
      buildSummaryJson({ ...baseInput(), taxPlan: null }),
    );
    expect(parsed.tax_plan).toBeNull();
  });

  it("ranks top merchants by spend, charges only, 3-token lowercase keys, capped at 5", () => {
    const parsed = JSON.parse(
      buildSummaryJson({
        ...baseInput(),
        txns: [
          txn({ date: "2025-01-01", amount: -10, description: "AAAA" }),
          txn({ date: "2025-01-02", amount: -20, description: "BBBB" }),
          txn({ date: "2025-01-03", amount: -30, description: "CCCC" }),
          txn({ date: "2025-01-04", amount: -40, description: "DDDD" }),
          txn({ date: "2025-01-05", amount: -50, description: "EEEE" }),
          txn({ date: "2025-01-06", amount: -60, description: "FFFF" }),
          txn({
            date: "2025-01-07",
            amount: -8.75,
            description: "STARBUCKS STORE 123",
          }),
          // Same first-3-tokens lowercased → same merchant bucket.
          txn({
            date: "2025-01-08",
            amount: -29.25,
            description: "STARBUCKS store 123 #2",
          }),
          txn({
            date: "2025-01-09",
            amount: -999,
            description: "TRANSFER GUY",
            is_transfer: true,
          }),
          txn({ date: "2025-01-10", amount: 500, description: "INCOME GUY" }),
        ],
      }),
    );
    expect(parsed.top_merchants).toEqual([
      { merchant: "ffff", count: 1, total: 60 },
      { merchant: "eeee", count: 1, total: 50 },
      { merchant: "dddd", count: 1, total: 40 },
      { merchant: "starbucks store 123", count: 2, total: 38 },
      { merchant: "cccc", count: 1, total: 30 },
    ]);
    expect(parsed.top_merchants).toHaveLength(5);
  });

  it("is deterministic for identical input", () => {
    expect(buildSummaryJson(baseInput())).toBe(buildSummaryJson(baseInput()));
    expect(buildTransactionsCsv(baseTxns())).toBe(
      buildTransactionsCsv(baseTxns()),
    );
  });
});

describe("buildPackageFiles", () => {
  it("returns exactly the three PackageFileNames with non-empty content", () => {
    const files = buildPackageFiles(baseInput());
    const expectedNames = Object.values(PackageFileNames).sort();
    expect(Object.keys(files).sort()).toEqual(expectedNames);
    for (const name of expectedNames) {
      expect(files[name as keyof typeof files].length).toBeGreaterThan(0);
    }
  });

  it("serves each file by name with content matching the individual builders", () => {
    const input = baseInput();
    const files = buildPackageFiles(input);
    expect(files[PackageFileNames.transactions]).toBe(
      buildTransactionsCsv(input.txns),
    );
    expect(files[PackageFileNames.deductions]).toBe(
      buildDeductionsCsv(input.txns),
    );
    expect(files[PackageFileNames.summary]).toBe(buildSummaryJson(input));
    expect(() => JSON.parse(files[PackageFileNames.summary])).not.toThrow();
  });
});
