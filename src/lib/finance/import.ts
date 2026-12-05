import type { StatementKind } from "@/lib/models/finance";
import { parseStatementDate } from "@/lib/dates";
import { BankStatementProcessor } from "@/lib/pdf/bank-statement-processor";

/**
 * Unified statement import entry point.
 *
 * Dispatches on file extension:
 *  - .pdf       -> existing BankStatementProcessor (src/lib/pdf/bank-statement-processor.ts)
 *  - .csv       -> delimited text with auto-detected columns
 *  - .ofx/.qfx  -> OFX v1 (SGML) and v2 (XML) STMTTRN blocks
 *  - .qif       -> Quicken Interchange Format records
 *
 * SIGN CONVENTION (matches FinanceTransaction.amount): POSITIVE = money in,
 * NEGATIVE = money out. PDF/OFX/QIF sources carry trusted signs already; CSV
 * and QIF rows get a credit-card heuristic (see applyCreditCardSignHeuristic).
 */

export interface ParsedStatementTxn {
  /** ISO date string (yyyy-mm-dd). */
  date: string;
  /** Signed amount: positive = money in, negative = money out. */
  amount: number;
  description: string;
  balance?: number;
  /** External identifier when the source format provides one (e.g. OFX FITID). */
  externalId?: string;
  /** Source page number (PDF only). */
  page?: number;
}

export interface ParsedStatement {
  transactions: ParsedStatementTxn[];
  /** Non-fatal issues encountered while parsing (skipped rows, unknown sections, ...). */
  warnings: string[];
}

export async function parseStatementTransactions(
  statementKind: StatementKind,
  filename: string,
  content: Uint8Array,
): Promise<ParsedStatement> {
  const dot = filename.lastIndexOf(".");
  const ext = dot >= 0 ? filename.slice(dot + 1).toLowerCase() : "";
  switch (ext) {
    case "pdf":
      return parsePdf(statementKind, filename, content);
    case "csv":
      return parseCsv(statementKind, filename, content);
    case "ofx":
    case "qfx":
      return parseOfx(statementKind, filename, content);
    case "qif":
      return parseQif(statementKind, filename, content);
    default:
      throw new Error(`Unsupported statement format: ${filename}`);
  }
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

/** Decode bytes as UTF-8 text and strip a leading BOM. */
function decodeText(content: Uint8Array): string {
  const text = new TextDecoder("utf-8").decode(content);
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Normalize a printed amount string to a signed number.
 * Strips currency symbols ($ £ €), whitespace and thousands commas;
 * parentheses mean negative, a minus sign means negative.
 * Returns null when nothing numeric remains (European decimal commas are not
 * supported — statement exports from the supported banks never use them).
 */
function normalizeAmount(raw: string): number | null {
  let s = raw.replace(/\s+/g, "");
  if (!s) return null;
  let negative = false;
  if (s.startsWith("(") && s.endsWith(")") && s.length >= 3) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/[$£€]/g, "").replace(/,/g, "");
  if (s.startsWith("-")) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return negative ? -n : n;
}

/**
 * Credit-card sign heuristic (shared by the CSV and QIF parsers).
 *
 * Many credit-card CSV/QIF exports list CHARGES as positive numbers and only
 * payments/credits as negatives — while our convention wants charges negative
 * (money out). When statementKind is "credit_card" and EVERY parsed amount is
 * >= 0, the file is almost certainly using that layout, so invert all signs.
 * If the amounts are already mixed-sign, the file is signed per our convention
 * and is trusted as-is. Bank statements are always trusted as-is.
 * Adds a warning so the transformation is visible to the user.
 */
function applyCreditCardSignHeuristic(
  statementKind: StatementKind,
  transactions: ParsedStatementTxn[],
  warnings: string[],
): void {
  if (
    statementKind !== "credit_card" ||
    transactions.length === 0 ||
    !transactions.every((t) => t.amount >= 0)
  ) {
    return;
  }
  for (const t of transactions) t.amount = -t.amount;
  warnings.push(
    `Inverted signs on ${transactions.length} credit-card transaction(s) — all amounts were non-negative (charges listed as positive)`,
  );
}

/** Error for content with neither transactions nor recognizable structure. */
function unparseableError(filename: string): Error {
  return new Error(`Could not parse statement: ${filename}`);
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

async function parsePdf(
  statementKind: StatementKind,
  filename: string,
  content: Uint8Array,
): Promise<ParsedStatement> {
  // The processor has no statement-kind input; PDF amounts are trusted as
  // printed (parenthesized/minus amounts are already negative in its output).
  void statementKind;
  const processor = new BankStatementProcessor();
  const raw = await processor.parseTransactions(content, filename);
  if (raw.length === 0) {
    // Zero rows means the PDF was unreadable or had no recognizable
    // transaction lines — either way there is nothing to import.
    throw unparseableError(filename);
  }
  const transactions = raw.map((r) => {
    const balance = r.balance ? processor.parseAmount(r.balance) : null;
    return {
      date: r.date,
      amount: Number(r.amount),
      description: r.description,
      ...(balance !== null ? { balance } : {}),
      page: r.statement_page,
    } satisfies ParsedStatementTxn;
  });
  return { transactions, warnings: [] };
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/** Canonical CSV column fields recognized by the header mapper. */
type CsvField = "date" | "description" | "amount" | "debit" | "credit" | "balance";

/** Header aliases (matched case-insensitively against trimmed cells). */
const CSV_ALIASES: Record<CsvField, readonly string[]> = {
  date: ["date", "transaction date", "posted date", "posting date"],
  description: [
    "description",
    "name",
    "payee",
    "memo",
    "details",
    "transaction",
    "narrative",
  ],
  amount: ["amount", "transaction amount", "value"],
  debit: ["debit", "withdrawal", "money out", "outflow"],
  credit: ["credit", "deposit", "money in", "inflow"],
  balance: ["balance", "running balance"],
};

/** All known alias strings, for header detection. */
const CSV_ALL_ALIASES: ReadonlySet<string> = new Set(
  Object.values(CSV_ALIASES).flat(),
);

/**
 * Pick the delimiter by counting , ; and \t in the first non-empty line;
 * most frequent wins, ties go to comma.
 */
function detectDelimiter(line: string): string {
  const counts: Array<[string, number]> = [
    [",", 0],
    [";", 0],
    ["\t", 0],
  ];
  for (const ch of line) {
    const c = counts.find(([d]) => d === ch);
    if (c) c[1]++;
  }
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ",";
}

/**
 * Split one CSV line into fields (RFC-4180-ish). Quoted fields may contain
 * delimiters and escaped "" quotes; a quote mid-field is literal. Multi-line
 * quoted fields are not supported (statement exports keep one row per line).
 */
function splitCsvLine(line: string, delimiter: string): string[] {
  const fields: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"' && cur === "") {
      inQuotes = true;
    } else if (ch === delimiter) {
      fields.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  fields.push(cur);
  return fields;
}

/** Map header cells to canonical fields; first matching column wins. */
function mapHeaderColumns(cells: string[]): Partial<Record<CsvField, number>> {
  const columns: Partial<Record<CsvField, number>> = {};
  cells.forEach((cell, idx) => {
    const name = cell.trim().toLowerCase();
    for (const field of Object.keys(CSV_ALIASES) as CsvField[]) {
      if (columns[field] === undefined && CSV_ALIASES[field].includes(name)) {
        columns[field] = idx;
      }
    }
  });
  return columns;
}

async function parseCsv(
  statementKind: StatementKind,
  filename: string,
  content: Uint8Array,
): Promise<ParsedStatement> {
  const text = decodeText(content);
  const lines = text.split(/\r\n|\r|\n/).filter((l) => l.trim() !== "");
  if (lines.length === 0) throw unparseableError(filename);

  const delimiter = detectDelimiter(lines[0]);
  const rows = lines.map((l) => splitCsvLine(l, delimiter));

  // Row 1 is a header only when it contains known column-name aliases; a data
  // row never consists solely of those words. Headerless CSVs are not
  // supported — positional guessing is too error-prone for financial data.
  const headerCells = rows[0].map((c) => c.trim().toLowerCase());
  const hasHeader = headerCells.some((c) => CSV_ALL_ALIASES.has(c));
  if (!hasHeader) throw unparseableError(filename);

  const columns = mapHeaderColumns(rows[0]);
  if (
    columns.date === undefined ||
    (columns.amount === undefined &&
      columns.debit === undefined &&
      columns.credit === undefined)
  ) {
    // Recognizable CSV header but no usable date/amount columns.
    throw unparseableError(filename);
  }

  const transactions: ParsedStatementTxn[] = [];
  const warnings: string[] = [];
  let skippedDates = 0;
  let skippedAmounts = 0;

  for (let i = 1; i < rows.length; i++) {
    const cells = rows[i];
    const cell = (idx: number | undefined): string =>
      idx === undefined || idx >= cells.length ? "" : cells[idx].trim();

    const date = parseStatementDate(cell(columns.date));
    if (!date) {
      skippedDates++;
      continue;
    }

    // Debit/credit columns: amount = credit - debit (blank = 0). Otherwise a
    // single signed amount column. Rounded to 2 decimals so the credit-debit
    // subtraction cannot introduce float noise (see models/finance.ts).
    let amount: number | null;
    if (columns.debit !== undefined || columns.credit !== undefined) {
      const debitRaw = cell(columns.debit);
      const creditRaw = cell(columns.credit);
      const debit = debitRaw === "" ? 0 : normalizeAmount(debitRaw);
      const credit = creditRaw === "" ? 0 : normalizeAmount(creditRaw);
      if (debit === null || credit === null) {
        skippedAmounts++;
        continue;
      }
      amount = Math.round((credit - debit) * 100) / 100;
    } else {
      amount = normalizeAmount(cell(columns.amount));
      if (amount === null) {
        skippedAmounts++;
        continue;
      }
    }

    const balanceRaw = cell(columns.balance);
    const balance =
      balanceRaw === "" ? null : normalizeAmount(balanceRaw);
    if (balanceRaw !== "" && balance === null) {
      // A bad balance alone is not fatal — keep the row, drop the balance.
      warnings.push(`Row ${i + 1}: unparseable balance "${balanceRaw}" ignored`);
    }

    transactions.push({
      date,
      amount,
      description: cell(columns.description),
      ...(balance !== null ? { balance } : {}),
    });
  }

  if (skippedDates > 0) {
    warnings.push(`Skipped ${skippedDates} row(s) with unparseable date`);
  }
  if (skippedAmounts > 0) {
    warnings.push(`Skipped ${skippedAmounts} row(s) with unparseable amount`);
  }

  applyCreditCardSignHeuristic(statementKind, transactions, warnings);

  if (transactions.length === 0) {
    // Every row was bad (or the file had only a header) and nothing about the
    // data itself was importable.
    throw unparseableError(filename);
  }
  return { transactions, warnings };
}

// ---------------------------------------------------------------------------
// OFX / QFX
// ---------------------------------------------------------------------------

/**
 * Extract a leaf-tag value from an OFX v1 (SGML, no closing tag) or v2 (XML)
 * block. Case-insensitive; captures up to the next '<' or end of line.
 */
function ofxField(block: string, tag: string): string | null {
  const m = new RegExp(`<${tag}>\\s*([^<\\r\\n]*)`, "i").exec(block);
  if (!m) return null;
  const v = m[1].trim();
  return v === "" ? null : v;
}

/** OFX DTPOSTED (YYYYMMDD[HHMMSS[...]]) -> ISO yyyy-mm-dd, or null. */
function ofxDate(raw: string): string | null {
  if (!/^\d{8}/.test(raw)) return null;
  return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
}

async function parseOfx(
  statementKind: StatementKind,
  filename: string,
  content: Uint8Array,
): Promise<ParsedStatement> {
  void statementKind; // OFX TRNAMT is signed per spec — trusted as-is.
  const text = decodeText(content);

  const blocks = [...text.matchAll(/<STMTTRN>([\s\S]*?)<\/STMTTRN>/gi)];
  if (blocks.length === 0) {
    // An OFX document (v1 header or <OFX> root) with no transactions is
    // recognizable structure — report empty; anything else is garbage.
    if (/<\s*OFX>|OFXHEADER/i.test(text)) {
      return {
        transactions: [],
        warnings: ["No <STMTTRN> transaction blocks found"],
      };
    }
    throw unparseableError(filename);
  }

  const transactions: ParsedStatementTxn[] = [];
  const warnings: string[] = [];
  let skipped = 0;

  for (const block of blocks) {
    const body = block[1];
    const dtRaw = ofxField(body, "DTPOSTED");
    const amtRaw = ofxField(body, "TRNAMT");
    const date = dtRaw !== null ? ofxDate(dtRaw) : null;
    const amount = amtRaw !== null ? normalizeAmount(amtRaw) : null;
    if (!date || amount === null) {
      skipped++;
      continue;
    }

    // description = NAME, or MEMO if NAME missing; "NAME MEMO" when both are
    // present and different.
    const name = ofxField(body, "NAME");
    const memo = ofxField(body, "MEMO");
    let description = name ?? "";
    if (name && memo && name.toLowerCase() !== memo.toLowerCase()) {
      description = `${name} ${memo}`;
    } else if (!name && memo) {
      description = memo;
    }

    const fitid = ofxField(body, "FITID");
    transactions.push({
      date,
      amount,
      description,
      ...(fitid !== null ? { externalId: fitid } : {}),
    });
  }

  if (skipped > 0) {
    warnings.push(
      `Skipped ${skipped} STMTTRN block(s) missing DTPOSTED or TRNAMT`,
    );
  }

  // LEDGERBAL/BALAMT is the statement-ending balance, not a per-transaction
  // one — attach it to the last transaction only.
  const balRaw = ofxField(text, "BALAMT");
  const balance = balRaw !== null ? normalizeAmount(balRaw) : null;
  if (balance !== null && transactions.length > 0) {
    transactions[transactions.length - 1].balance = balance;
  }

  if (transactions.length === 0) {
    // OFX header present but every block was unusable.
    throw unparseableError(filename);
  }
  return { transactions, warnings };
}

// ---------------------------------------------------------------------------
// QIF
// ---------------------------------------------------------------------------

/** QIF record fields collected between ^ separators. */
interface QifRecord {
  date?: string;
  amount?: string;
  payee?: string;
  memo?: string;
  hasFields: boolean;
}

/** Account-type headers whose records are transactions. */
const QIF_TXN_TYPE = /^!type\s*:\s*(bank|ccard|cash)\b/i;

async function parseQif(
  statementKind: StatementKind,
  filename: string,
  content: Uint8Array,
): Promise<ParsedStatement> {
  const text = decodeText(content);
  const lines = text.split(/\r\n|\r|\n/);

  const transactions: ParsedStatementTxn[] = [];
  const warnings: string[] = [];
  let skippedRecords = 0;
  // Section mode: "txn" after a transaction !Type header, "skip" after any
  // other !Type section. Records before any header are leniently treated as
  // transactions (some exporters omit the !Type line).
  let mode: "txn" | "skip" = "txn";
  let record: QifRecord | null = null;
  // QIF structure = ! headers and/or ^ record separators; plain prose with
  // neither is not a QIF file.
  let sawStructure = false;

  const flush = (): void => {
    if (!record) return;
    const r = record;
    record = null;
    if (!r.hasFields) return;

    const date = r.date !== undefined ? parseStatementDate(r.date) : null;
    const amount = r.amount !== undefined ? normalizeAmount(r.amount) : null;
    if (!date || amount === null) {
      skippedRecords++;
      return;
    }
    transactions.push({
      date,
      amount,
      description: r.payee || r.memo || "QIF transaction",
    });
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith("!")) {
      flush();
      sawStructure = true;
      if (QIF_TXN_TYPE.test(trimmed)) {
        mode = "txn";
      } else {
        mode = "skip";
        // Only !Type:* sections are notable; !Option/!Account etc. are
        // metadata headers that carry no transaction records.
        if (/^!type/i.test(trimmed)) {
          warnings.push(`Skipped non-transaction QIF section: ${trimmed}`);
        }
      }
      continue;
    }

    if (mode === "skip") continue; // records of a skipped section

    if (trimmed === "^") {
      flush();
      sawStructure = true;
      continue;
    }

    record ??= { hasFields: false };
    const code = trimmed[0].toUpperCase();
    const value = trimmed.slice(1).trim();
    switch (code) {
      case "D":
        record.date = value;
        record.hasFields = true;
        break;
      case "T":
      case "U": // U = amount (no clearing) — same normalization
        record.amount = value;
        record.hasFields = true;
        break;
      case "P":
        record.payee = value;
        record.hasFields = true;
        break;
      case "M":
        record.memo = value;
        record.hasFields = true;
        break;
      case "L": // category — recognized, not emitted
      case "C": // cleared status — recognized, not emitted
        record.hasFields = true;
        break;
      default:
        break; // split/split-memo/address codes etc. — ignored
    }
  }
  flush();

  if (skippedRecords > 0) {
    warnings.push(
      `Skipped ${skippedRecords} QIF record(s) with unparseable date or amount`,
    );
  }

  applyCreditCardSignHeuristic(statementKind, transactions, warnings);

  if (transactions.length === 0 && !sawStructure) {
    throw unparseableError(filename);
  }
  return { transactions, warnings };
}
