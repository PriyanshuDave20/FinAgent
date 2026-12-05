/** Unit coverage for the deterministic classify engine (sort + deductions). */
import { describe, expect, it } from "vitest";
import {
  FinanceTransactionSchema,
  type FinanceTransaction,
} from "@/lib/models/finance";
import { classifyTransactions } from "@/lib/finance/classify";

/** Fixture via the shared schema so every default (id, is_transfer, …) applies. */
function txn(overrides: Partial<FinanceTransaction> = {}): FinanceTransaction {
  return FinanceTransactionSchema.parse({
    date: "2024-03-15",
    amount: -42.0,
    description: "UNKNOWN MERCHANT",
    ...overrides,
  });
}

describe("classifyTransactions — business expenses", () => {
  it("aws charge → business + deductible software_saas with the standard note", () => {
    const [out] = classifyTransactions([
      txn({ description: "AWS CLOUD SERVICES", amount: -89.0 }),
    ]);
    expect(out.sort).toBe("business");
    expect(out.sort_confidence).toBe(0.9);
    expect(out.deductible).toBe(true);
    expect(out.deduction_category).toBe("software_saas");
    expect(out.deduction_note).toBe(
      "Ordinary and necessary business software/services.",
    );
  });

  it("matching is case-insensitive", () => {
    const [out] = classifyTransactions([txn({ description: "aws", amount: -11.5 })]);
    expect(out.sort).toBe("business");
    expect(out.deduction_category).toBe("software_saas");
  });

  it("office rent beats home rent: 'OFFICE RENT JAN' → business + home_office", () => {
    const [out] = classifyTransactions([
      txn({ description: "OFFICE RENT JAN", amount: -1200 }),
    ]);
    expect(out.sort).toBe("business");
    expect(out.sort_confidence).toBe(0.9);
    expect(out.sort_reason).toContain("Office rent/lease");
    expect(out.deductible).toBe(true);
    expect(out.deduction_category).toBe("home_office");
    expect(out.deduction_note).toBe(
      "Home office or workspace rent — keep the lease; may be deductible in full or part.",
    );
  });

  it("'CLIENT DINNER' → business + meals note (50% rule)", () => {
    const [out] = classifyTransactions([
      txn({ description: "CLIENT DINNER - JOES", amount: -120.4 }),
    ]);
    expect(out.sort).toBe("business");
    expect(out.deductible).toBe(true);
    expect(out.deduction_category).toBe("meals");
    expect(out.deduction_note).toBe(
      "Meals are generally 50% deductible — confirm with your accountant.",
    );
  });

  it("uber ride is only deductible when the row sorts business (mileage note)", () => {
    const [biz] = classifyTransactions([
      txn({ description: "UBER TRIP - CLIENT SITE VISIT", amount: -34.5 }),
    ]);
    expect(biz.sort).toBe("business"); // business signal comes from "client"
    expect(biz.deductible).toBe(true);
    expect(biz.deduction_category).toBe("mileage_transport");
    expect(biz.deduction_note).toBe(
      "Track business vs personal miles/use — only the business portion is deductible.",
    );

    const [bareUber] = classifyTransactions([txn({ description: "UBER TRIP HOME", amount: -18.2 })]);
    expect(bareUber.sort).toBe("unresolved"); // uber alone is not a sort signal
    expect(bareUber.deductible).toBe(false);
  });

  it("liability insurance → business + insurance premium note", () => {
    const [out] = classifyTransactions([
      txn({ description: "LIABILITY INSURANCE PREMIUM", amount: -120 }),
    ]);
    expect(out.sort).toBe("business");
    expect(out.deduction_category).toBe("insurance");
    expect(out.deduction_note).toBe("Business insurance premiums.");
  });

  it("facebook ads → business + advertising note", () => {
    const [out] = classifyTransactions([
      txn({ description: "FACEBOOK ADS CAMPAIGN", amount: -250 }),
    ]);
    expect(out.sort).toBe("business");
    expect(out.deduction_category).toBe("advertising_marketing");
    expect(out.deduction_note).toBe("Advertising and marketing expense.");
  });

  it("conference ticket → business + education note", () => {
    const [out] = classifyTransactions([
      txn({ description: "CONFERENCE TICKET", amount: -499 }),
    ]);
    expect(out.sort).toBe("business");
    expect(out.deduction_category).toBe("education");
    expect(out.deduction_note).toBe(
      "Education that maintains or improves skills for your current business.",
    );
  });

  it("client laptop → business + equipment note", () => {
    const [out] = classifyTransactions([
      txn({ description: "CLIENT LAPTOP - APPLE STORE", amount: -1999 }),
    ]);
    expect(out.sort).toBe("business");
    expect(out.deduction_category).toBe("equipment");
    expect(out.deduction_note).toBe(
      "May qualify for Section 179 expensing — confirm with your accountant.",
    );
  });

  it("client phone line → business + phone_internet note", () => {
    const [out] = classifyTransactions([
      txn({ description: "VERIZON - CLIENT CALL LINE", amount: -95 }),
    ]);
    expect(out.sort).toBe("business");
    expect(out.deduction_category).toBe("phone_internet");
    expect(out.deduction_note).toBe(
      "Business-use percentage of the bill is deductible — keep usage records.",
    );
  });

  it("business row with no deduction-category hit is not deductible", () => {
    const [out] = classifyTransactions([
      txn({ description: "CLIENT GIFT BASKET", amount: -60 }),
    ]);
    expect(out.sort).toBe("business");
    expect(out.deductible).toBe(false);
    expect(out.deduction_category).toBeNull();
    expect(out.deduction_note).toBeNull();
  });
});

describe("classifyTransactions — personal expenses", () => {
  it("groceries → personal, never deductible", () => {
    const [out] = classifyTransactions([txn({ description: "KROGER #4412", amount: -76.4 })]);
    expect(out.sort).toBe("personal");
    expect(out.sort_confidence).toBe(0.85);
    expect(out.sort_reason).toContain("kroger");
    expect(out.deductible).toBe(false);
    expect(out.deduction_category).toBeNull();
    expect(out.deduction_note).toBeNull();
  });

  it("bare 'RENT' → personal home rent (conflict rule loses to office)", () => {
    const [out] = classifyTransactions([txn({ description: "RENT", amount: -1450 })]);
    expect(out.sort).toBe("personal");
    expect(out.sort_confidence).toBe(0.85);
    expect(out.sort_reason).toContain("home rent");
    expect(out.deductible).toBe(false);
  });

  it("plain 'PIZZA' → personal, not deductible", () => {
    const [out] = classifyTransactions([txn({ description: "PIZZA HUT", amount: -23.1 })]);
    expect(out.sort).toBe("personal");
    expect(out.deductible).toBe(false);
    expect(out.deduction_category).toBeNull();
  });

  it("streaming/gym/pharmacy clusters are personal", () => {
    const out = classifyTransactions([
      txn({ description: "NETFLIX MONTHLY", amount: -15.49 }),
      txn({ description: "PLANET GYM", amount: -39 }),
      txn({ description: "CVS PHARMACY", amount: -22 }),
    ]);
    expect(out.map((r) => r.sort)).toEqual(["personal", "personal", "personal"]);
    expect(out.every((r) => !r.deductible)).toBe(true);
  });

  it("personal keyword loses to an earlier business rule (first hit wins)", () => {
    // "aws" (business) is ordered before "walmart" (personal).
    const [out] = classifyTransactions([
      txn({ description: "WALMART AWS GIFT CARD", amount: -50 }),
    ]);
    expect(out.sort).toBe("business");
  });
});

describe("classifyTransactions — income (amount > 0)", () => {
  it("'INVOICE 1042 - CLIENT PAYMENT' → business income, never deductible", () => {
    const [out] = classifyTransactions([
      txn({ description: "INVOICE 1042 - CLIENT PAYMENT", amount: 2500 }),
    ]);
    expect(out.sort).toBe("business");
    expect(out.sort_confidence).toBe(0.9);
    expect(out.sort_reason).toContain("business income");
    expect(out.deductible).toBe(false);
    expect(out.deduction_category).toBeNull();
    expect(out.deduction_note).toBeNull();
  });

  it("'INTEREST PAID' positive → personal (not business income)", () => {
    const [out] = classifyTransactions([txn({ description: "INTEREST PAID", amount: 12.34 })]);
    expect(out.sort).toBe("personal");
    expect(out.sort_confidence).toBe(0.85);
    expect(out.sort_reason).toContain("not business income");
    expect(out.deductible).toBe(false);
  });

  it("positive deposit with no signal → unresolved", () => {
    const [out] = classifyTransactions([txn({ description: "CASH DEPOSIT", amount: 300 })]);
    expect(out.sort).toBe("unresolved");
    expect(out.sort_confidence).toBe(0.2);
    expect(out.deductible).toBe(false);
  });
});

describe("classifyTransactions — transfers, no signal, zero", () => {
  it("ACH transfer → unresolved + never deductible (exact reason)", () => {
    const [out] = classifyTransactions([
      txn({ description: "ACH TRANSFER TO SAVINGS", amount: -500, is_transfer: true }),
    ]);
    expect(out.sort).toBe("unresolved");
    expect(out.sort_confidence).toBe(0.9);
    expect(out.sort_reason).toBe(
      "internal transfer — excluded from income/expense analysis",
    );
    expect(out.deductible).toBe(false);
    expect(out.deduction_category).toBeNull();
  });

  it("transfer wins even when the description looks like business software", () => {
    const [out] = classifyTransactions([
      txn({ description: "AWS TRANSFER FROM CHECKING", amount: -89, is_transfer: true }),
    ]);
    expect(out.sort).toBe("unresolved");
    expect(out.deductible).toBe(false);
  });

  it("'AMZN MKTP' → unresolved 'no signal — review manually'", () => {
    const [out] = classifyTransactions([
      txn({ description: "AMZN MKTP US*2K48D", amount: -54.32 }),
    ]);
    expect(out.sort).toBe("unresolved");
    expect(out.sort_confidence).toBe(0.2);
    expect(out.sort_reason).toBe("no signal — review manually");
    expect(out.deductible).toBe(false);
  });

  it("zero-amount row falls through to no signal", () => {
    const [out] = classifyTransactions([txn({ description: "MEMO POSTING", amount: 0 })]);
    expect(out.sort).toBe("unresolved");
    expect(out.sort_confidence).toBe(0.2);
    expect(out.deductible).toBe(false);
  });
});

describe("classifyTransactions — entity confidence bonus", () => {
  it("entity name in description adds +0.1, capped at 0.95", () => {
    const row = txn({ description: "ACME CORP AWS", amount: -50 });

    const [plain] = classifyTransactions([row]);
    expect(plain.sort_confidence).toBe(0.9);

    const [bonus] = classifyTransactions([row], "ACME CORP");
    expect(bonus.sort).toBe("business");
    expect(bonus.sort_confidence).toBe(0.95); // 0.9 + 0.1 → capped

    const [personalBonus] = classifyTransactions(
      [txn({ description: "ACME CORP KROGER", amount: -30 })],
      "ACME CORP",
    );
    expect(personalBonus.sort).toBe("personal");
    expect(personalBonus.sort_confidence).toBe(0.95); // 0.85 + 0.1 → capped
  });

  it("entity match is case-insensitive; null/blank entity behaves like none", () => {
    const row = txn({ description: "ACME CORP AWS", amount: -50 });
    expect(classifyTransactions([row], "acme corp")[0].sort_confidence).toBe(0.95);
    expect(classifyTransactions([row], null)[0].sort_confidence).toBe(0.9);
    expect(classifyTransactions([row], "  ")[0].sort_confidence).toBe(0.9);
    // entity that does not appear in the description → no bonus
    expect(classifyTransactions([row], "GLOBEX")[0].sort_confidence).toBe(0.9);
  });
});

describe("classifyTransactions — purity and batch behavior", () => {
  it("returns copies and never mutates the input rows", () => {
    const row = txn({ description: "AWS", amount: -10 });
    const snapshot = { ...row };
    const [out] = classifyTransactions([row]);
    expect(out).not.toBe(row);
    expect(row).toEqual(snapshot); // defaults untouched (sort "unresolved", deductible false)
    expect(out.sort).toBe("business");
  });

  it("classifies each row independently and preserves order + ids", () => {
    const rows = [
      txn({ description: "AWS", amount: -10 }),
      txn({ description: "KROGER", amount: -20 }),
      txn({ description: "INVOICE 7 CLIENT", amount: 30 }),
    ];
    const out = classifyTransactions(rows);
    expect(out.map((r) => r.sort)).toEqual(["business", "personal", "business"]);
    expect(out.map((r) => r.id)).toEqual(rows.map((r) => r.id));
    expect(out.map((r) => r.amount)).toEqual([-10, -20, 30]);
  });

  it("same input → same output (deterministic)", () => {
    const rows = [
      txn({ description: "OFFICE RENT JAN", amount: -1200 }),
      txn({ description: "CLIENT DINNER", amount: -80 }),
      txn({ description: "AMZN MKTP", amount: -30 }),
    ];
    expect(classifyTransactions(rows)).toEqual(classifyTransactions(rows));
  });
});
