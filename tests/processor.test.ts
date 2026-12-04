/** Port of test_bank_statement_processor_categorize. */
import { describe, expect, it } from "vitest";
import { BankStatementProcessor } from "@/lib/pdf/bank-statement-processor";
import { parseStatementDate } from "@/lib/dates";

describe("BankStatementProcessor", () => {
  const processor = new BankStatementProcessor();

  it("categorizes AWS transactions as Cloud/Hosting", () => {
    const [category, confidence] =
      processor.categorizeTransaction("AWS Cloud Services");
    expect(category).toBe("Cloud/Hosting");
    expect(confidence).toBeGreaterThanOrEqual(0.85);
  });

  it("falls back to Uncategorized for unknown vendors", () => {
    const [category, confidence] =
      processor.categorizeTransaction("Random vendor XYZ");
    expect(category).toBe("Uncategorized");
    expect(confidence).toBe(0.3);
  });

  it("parses amounts with commas, $ and parentheses", () => {
    expect(processor.parseAmount("1,234.56")).toBe(1234.56);
    expect(processor.parseAmount("$45.00")).toBe(45);
    expect(processor.parseAmount("(50.00)")).toBe(-50);
    expect(processor.parseAmount("abc")).toBeNull();
    expect(processor.parseAmount("")).toBeNull();
  });

  it("parses dates in the Python format order (m/d before d/m)", () => {
    expect(parseStatementDate("01/15/2024")).toBe("2024-01-15");
    expect(parseStatementDate("2024-01-15")).toBe("2024-01-15");
    expect(parseStatementDate("Jan 15, 2024")).toBe("2024-01-15");
    expect(parseStatementDate("15 Jan 2024")).toBe("2024-01-15");
    expect(parseStatementDate("garbage")).toBeNull();
  });

  it("parses transactions from statement text", async () => {
    const text = [
      "FIRST NATIONAL BANK - BUSINESS CHECKING",
      "Date        Description                Amount     Balance",
      "01/15/2024  AWS Cloud Services         1,234.56    10,000.00",
      "01/16/2024  PAYROLL DIRECT DEP        25,000.00   35,000.00",
    ].join("\n");

    const txns = await processor.parseTransactions(
      new TextEncoder().encode("not-a-real-pdf") as unknown as Uint8Array,
      "stmt-1",
    );
    expect(txns).toEqual([]); // invalid PDF bytes → no pages

    // exercise the text parser directly through a synthetic page
    const parsed = (
      processor as unknown as {
        parseText: (t: string, s: string, p: number) => unknown[];
      }
    ).parseText(text, "stmt-1", 1);
    expect(parsed).toHaveLength(2);
    const first = parsed[0] as { date: string; amount: string; description: string };
    expect(first.date).toBe("2024-01-15");
    expect(first.amount).toBe("1234.56");
    expect(first.description).toBe("AWS Cloud Services");
  });
});
