/**
 * Pure normalization helpers for the finance import pipeline (Stage B of the
 * runner). No I/O, no LLM, no ambient time: same parsed rows in → the same
 * normalized FinanceTransaction rows out, so output is deterministic and
 * unit-testable.
 *
 * Merges every uploaded file's parsed rows into one FinanceTransaction list:
 * - deterministic ids (`txn_0001`… assigned AFTER the sort below)
 * - statement_id: one per uploaded file (`stmt_1`…), assigned by the caller
 * - statement_page from the parser's page (default 1)
 * - currency "USD" (schema default, made explicit)
 * - is_transfer via the own-account transfer keyword regex — consistent with
 *   the PDF processor's "Transfer" category rule (transfer/wire/ach/zelle/
 *   venmo), but word-bounded so "attached"/"wired" don't false-positive
 * - sorted by date asc, then description, then amount
 */
import {
  FinanceTransactionSchema,
  type FinanceTransaction,
  type StatementKind,
} from "@/lib/models/finance";
import type { ParsedStatement } from "./import";

/** Own-account movement keywords (money between the user's own accounts). */
const TRANSFER_PATTERN = /\b(transfer|wire|ach|zelle|venmo)\b/i;

/** True when the description looks like a transfer between own accounts. */
export function isTransferDescription(description: string): boolean {
  return TRANSFER_PATTERN.test(description);
}

/** One uploaded file's parse result, with its assigned statement id. */
export interface ParsedFile {
  filename: string;
  statementId: string;
  parsed: ParsedStatement;
}

/** Statement ids are `stmt_1`, `stmt_2`, … in upload order. */
export function statementIdFor(fileIndex: number): string {
  return `stmt_${fileIndex + 1}`;
}

/**
 * Merge, normalize and deterministically id parsed statement rows.
 * Sign convention holds: positive = money in, negative = money out.
 */
export function normalizeTransactions(
  files: ParsedFile[],
  statementKind: StatementKind,
): FinanceTransaction[] {
  const rows: Array<{
    date: string;
    amount: number;
    description: string;
    balance: string | null;
    statement_id: string;
    statement_page: number;
  }> = [];

  for (const file of files) {
    for (const t of file.parsed.transactions) {
      rows.push({
        date: t.date,
        amount: t.amount,
        description: t.description,
        // FinanceTransaction.balance is a printed-string or null; the parser
        // hands us a number, so format it as 2dp money text.
        balance:
          typeof t.balance === "number" && Number.isFinite(t.balance)
            ? t.balance.toFixed(2)
            : null,
        statement_id: file.statementId,
        statement_page:
          typeof t.page === "number" && Number.isInteger(t.page) && t.page > 0
            ? t.page
            : 1,
      });
    }
  }

  rows.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.description.localeCompare(b.description) ||
      a.amount - b.amount,
  );

  return rows.map((r, i) =>
    FinanceTransactionSchema.parse({
      id: `txn_${String(i + 1).padStart(4, "0")}`,
      statement_id: r.statement_id,
      statement_page: r.statement_page,
      date: r.date,
      amount: r.amount,
      currency: "USD",
      description: r.description,
      balance: r.balance,
      statement_kind: statementKind,
      is_transfer: isTransferDescription(r.description),
    }),
  );
}
