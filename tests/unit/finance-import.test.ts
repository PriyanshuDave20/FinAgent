/** Unit coverage for the unified statement importer (CSV / OFX / QIF). */
import { describe, expect, it } from "vitest";
import {
  parseStatementTransactions,
  type ParsedStatement,
} from "@/lib/finance/import";

const encoder = new TextEncoder();
function bytes(text: string): Uint8Array {
  return encoder.encode(text);
}

/** Await + assert the happy path in one call. */
async function parse(
  statementKind: "bank" | "credit_card",
  filename: string,
  text: string,
): Promise<ParsedStatement> {
  return parseStatementTransactions(statementKind, filename, bytes(text));
}

describe("parseStatementTransactions — CSV (signed amount column)", () => {
  it("maps header aliases and keeps signs, balance and order", async () => {
    const out = await parse(
      "bank",
      "checking.csv",
      [
        "Date,Description,Amount,Balance",
        "01/15/2024,AMAZON MKTP,-54.32,1234.56",
        "01/16/2024,CLIENT PAYMENT,2500.00,3734.56",
        "",
      ].join("\n"),
    );
    expect(out.warnings).toEqual([]);
    expect(out.transactions).toHaveLength(2);
    expect(out.transactions[0]).toEqual({
      date: "2024-01-15",
      amount: -54.32,
      description: "AMAZON MKTP",
      balance: 1234.56,
    });
    expect(out.transactions[1]).toEqual({
      date: "2024-01-16",
      amount: 2500.0,
      description: "CLIENT PAYMENT",
      balance: 3734.56,
    });
  });

  it("accepts alternate header aliases (posted date, narrative)", async () => {
    const out = await parse(
      "bank",
      "statement.csv",
      [
        "Posted Date,Narrative,Transaction Amount",
        "2024-01-15,AMAZON MKTP,-54.32",
      ].join("\n"),
    );
    expect(out.transactions[0]).toEqual({
      date: "2024-01-15",
      amount: -54.32,
      description: "AMAZON MKTP",
    });
  });
});

describe("parseStatementTransactions — CSV (debit/credit columns)", () => {
  it("amount = credit - debit, blanks count as zero", async () => {
    const out = await parse(
      "bank",
      "columns.csv",
      [
        "Transaction Date,Details,Debit,Credit,Running Balance",
        "2024-01-15,KROGER #4412,76.40,,1200.00",
        "2024-01-16,INVOICE 1042,,2500.00,3700.00",
      ].join("\n"),
    );
    expect(out.warnings).toEqual([]);
    expect(out.transactions.map((t) => t.amount)).toEqual([-76.4, 2500.0]);
    expect(out.transactions.map((t) => t.balance)).toEqual([1200.0, 3700.0]);
  });
});

describe("parseStatementTransactions — CSV (credit-card sign heuristic)", () => {
  it("inverts signs when a credit-card file is all non-negative", async () => {
    const out = await parse(
      "credit_card",
      "card.csv",
      [
        "Date,Description,Amount",
        "01/15/2024,UBER TRIP,34.50",
        "01/16/2024,NETFLIX,15.49",
      ].join("\n"),
    );
    expect(out.transactions.map((t) => t.amount)).toEqual([-34.5, -15.49]);
    expect(out.warnings).toHaveLength(1);
    expect(out.warnings[0]).toContain("Inverted signs on 2");
  });

  it("trusts mixed-sign credit-card files as-is", async () => {
    const out = await parse(
      "credit_card",
      "card.csv",
      [
        "Date,Description,Amount",
        "01/15/2024,UBER TRIP,-34.50",
        "01/16/2024,PAYMENT THANK YOU,500.00",
      ].join("\n"),
    );
    expect(out.transactions.map((t) => t.amount)).toEqual([-34.5, 500.0]);
    expect(out.warnings).toEqual([]);
  });

  it("never inverts for bank statements", async () => {
    const out = await parse(
      "bank",
      "bank.csv",
      ["Date,Description,Amount", "01/15/2024,DEPOSIT,34.50"].join("\n"),
    );
    expect(out.transactions[0].amount).toBe(34.5);
    expect(out.warnings).toEqual([]);
  });
});

describe("parseStatementTransactions — CSV (amount formats + bad rows)", () => {
  it("strips currency symbols/thousands commas and treats parentheses as negative; skips bad dates with a warning", async () => {
    const out = await parse(
      "bank",
      "messy.csv",
      [
        "Date,Description,Amount,Balance",
        '01/15/2024,"SHELL OIL","$1,234.56","$5,000.00"',
        '01/16/2024,ADJUSTMENT,(42.00),"4,958.00"',
        "NOT A DATE,GHOST ROW,1.00,1.00",
      ].join("\n"),
    );
    expect(out.transactions).toHaveLength(2);
    expect(out.transactions[0].amount).toBe(1234.56);
    expect(out.transactions[0].balance).toBe(5000.0);
    expect(out.transactions[1].amount).toBe(-42.0);
    expect(out.warnings).toEqual(["Skipped 1 row(s) with unparseable date"]);
  });
});

describe("parseStatementTransactions — CSV (other delimiters)", () => {
  it("parses semicolon-delimited files", async () => {
    const out = await parse(
      "bank",
      "eu.csv",
      [
        "Date;Description;Amount;Balance",
        "2024-01-15;AMAZON MKTP;-54.32;1234.56",
      ].join("\n"),
    );
    expect(out.transactions[0].amount).toBe(-54.32);
    expect(out.transactions[0].description).toBe("AMAZON MKTP");
  });

  it("parses tab-delimited files", async () => {
    const out = await parse(
      "bank",
      "tabs.csv",
      "Date\tDescription\tAmount\n2024-01-16\tKROGER\t-76.40\n",
    );
    expect(out.transactions[0].amount).toBe(-76.4);
    expect(out.transactions[0].date).toBe("2024-01-16");
  });
});

describe("parseStatementTransactions — OFX/QFX", () => {
  const ofx = [
    "OFXHEADER:100",
    "DATA:OFXSGML",
    "VERSION:102",
    "",
    "<OFX>",
    "<BANKMSGSRSV1>",
    "<STMTTRNRS>",
    "<STMTRS>",
    "<BANKTRANLIST>",
    "<STMTTRN>",
    "<TRNTYPE>DEBIT",
    "<DTPOSTED>20240115120000",
    "<TRNAMT>-54.32",
    "<FITID>TXN001",
    "<NAME>AMAZON MKTP",
    "</STMTTRN>",
    "<stmttrn>",
    "<dtposted>20240116093000",
    "<trnamt>2500.00",
    "<fitid>TXN002",
    "<name>CLIENT PAYMENT",
    "<memo>Wire in</memo>",
    "</stmttrn>",
    "<STMTTRN>",
    "<DTPOSTED>20240117",
    "<TRNAMT>12.00",
    "<FITID>TXN003",
    "<MEMO>INTEREST EARNED",
    "</STMTTRN>",
    "</BANKTRANLIST>",
    "<LEDGERBAL>",
    "<BALAMT>3734.56",
    "<DTASOF>20240131",
    "</LEDGERBAL>",
    "</STMTRS>",
    "</STMTTRNRS>",
    "</BANKMSGSRSV1>",
    "</OFX>",
  ].join("\n");

  it("parses v1 SGML blocks with mixed-case tags and datetime DTPOSTED", async () => {
    const out = await parse("bank", "statement.ofx", ofx);
    expect(out.warnings).toEqual([]);
    expect(out.transactions).toHaveLength(3);
    expect(out.transactions[0]).toEqual({
      date: "2024-01-15",
      amount: -54.32,
      description: "AMAZON MKTP",
      externalId: "TXN001",
    });
    // NAME + MEMO both present and different -> concatenated.
    expect(out.transactions[1]).toMatchObject({
      date: "2024-01-16",
      amount: 2500.0,
      description: "CLIENT PAYMENT Wire in",
      externalId: "TXN002",
    });
    // NAME missing -> MEMO alone; LEDGERBAL.BALAMT attaches to the last txn.
    expect(out.transactions[2]).toEqual({
      date: "2024-01-17",
      amount: 12.0,
      description: "INTEREST EARNED",
      externalId: "TXN003",
      balance: 3734.56,
    });
  });

  it("dispatches .qfx to the OFX parser", async () => {
    const out = await parse("bank", "statement.qfx", ofx);
    expect(out.transactions).toHaveLength(3);
  });

  it("skips blocks missing DTPOSTED/TRNAMT with a warning", async () => {
    const out = await parse(
      "bank",
      "partial.ofx",
      [
        "<OFX>",
        "<STMTTRN>",
        "<DTPOSTED>20240115",
        "<TRNAMT>-5.00",
        "</STMTTRN>",
        "<STMTTRN>",
        "<NAME>NO AMOUNT ROW",
        "</STMTTRN>",
        "</OFX>",
      ].join("\n"),
    );
    expect(out.transactions).toHaveLength(1);
    expect(out.transactions[0].amount).toBe(-5.0);
    expect(out.warnings).toEqual([
      "Skipped 1 STMTTRN block(s) missing DTPOSTED or TRNAMT",
    ]);
  });

  it("parses OFX v2 XML leaf tags", async () => {
    const out = await parse(
      "bank",
      "v2.ofx",
      [
        "<?xml version=\"1.0\"?>",
        "<OFX>",
        "<STMTTRN>",
        "<DTPOSTED>20240115120000</DTPOSTED>",
        "<TRNAMT>-54.32</TRNAMT>",
        "<FITID>X1</FITID>",
        "<NAME>AMAZON MKTP</NAME>",
        "</STMTTRN>",
        "</OFX>",
      ].join("\n"),
    );
    expect(out.transactions[0]).toEqual({
      date: "2024-01-15",
      amount: -54.32,
      description: "AMAZON MKTP",
      externalId: "X1",
    });
  });
});

describe("parseStatementTransactions — QIF", () => {
  it("parses !Type:Bank D/T/P/M records, skips a non-transaction section", async () => {
    const out = await parse(
      "bank",
      "export.qif",
      [
        "!Type:Bank",
        "D01/15/2024",
        "T-54.32",
        "PAMAZON MKTP",
        "MOnline order",
        "^",
        "D01/16/2024",
        "T2500.00",
        "PINVOICE 1042",
        "^",
        "D01/17/2024",
        "T-12.00",
        "PNETFLIX",
        "LSubscriptions",
        "C*",
        "^",
        "!Type:Cat",
        "NGroceries",
        "DFood",
        "^",
      ].join("\n"),
    );
    expect(out.transactions).toHaveLength(3);
    expect(out.transactions[0]).toEqual({
      date: "2024-01-15",
      amount: -54.32,
      description: "AMAZON MKTP",
    });
    expect(out.transactions[1]).toEqual({
      date: "2024-01-16",
      amount: 2500.0,
      description: "INVOICE 1042",
    });
    expect(out.transactions[2]).toEqual({
      date: "2024-01-17",
      amount: -12.0,
      description: "NETFLIX",
    });
    expect(out.warnings).toEqual([
      "Skipped non-transaction QIF section: !Type:Cat",
    ]);
  });

  it("applies the credit-card inversion heuristic to QIF amounts", async () => {
    const out = await parse(
      "credit_card",
      "card.qif",
      ["!Type:CCard", "D01/15/2024", "T34.50", "PUBER TRIP", "^"].join("\n"),
    );
    expect(out.transactions[0].amount).toBe(-34.5);
    expect(out.warnings).toHaveLength(1);
  });
});

describe("parseStatementTransactions — rejection cases", () => {
  it("throws for unsupported extensions", async () => {
    await expect(
      parseStatementTransactions("bank", "statement.xls", bytes("Date,Amount")),
    ).rejects.toThrow("Unsupported statement format: statement.xls");
    await expect(
      parseStatementTransactions("bank", "noextension", bytes("Date,Amount")),
    ).rejects.toThrow("Unsupported statement format: noextension");
  });

  it("throws for empty content in every text format", async () => {
    for (const filename of ["empty.csv", "empty.ofx", "empty.qif"]) {
      await expect(
        parseStatementTransactions("bank", filename, bytes("")),
      ).rejects.toThrow(`Could not parse statement: ${filename}`);
    }
  });

  it("throws for garbage content with no recognizable structure", async () => {
    const garbage = "this file is definitely not a statement!!";
    for (const filename of ["junk.csv", "junk.ofx", "junk.qif"]) {
      await expect(
        parseStatementTransactions("bank", filename, bytes(garbage)),
      ).rejects.toThrow(`Could not parse statement: ${filename}`);
    }
  });

  it("throws for a CSV header with no usable date/amount columns", async () => {
    await expect(
      parse("bank", "wrong.csv", "Foo,Bar\n1,2\n"),
    ).rejects.toThrow("Could not parse statement: wrong.csv");
  });
});
