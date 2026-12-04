/**
 * Bank statement PDF processor.
 * Port of backend/app/rag/document_processor.py (BankStatementProcessor).
 *
 * Serverless tradeoff: pdfplumber's table extraction has no JS equivalent, so
 * the Python text-regex path is the primary (and only) parser here. Both
 * Python regex patterns are ported verbatim, including group indexing.
 */
import { extractText, getDocumentProxy } from "unpdf";
import { parseStatementDate, type IsoDate } from "@/lib/dates";
import { formatAmount } from "@/lib/models/reconciliation";

export interface RawTransaction {
  id: string;
  statement_id: string;
  statement_page: number;
  date: IsoDate;
  amount: string;
  description: string;
  balance: string;
  raw: Record<string, unknown>;
}

export interface ParsedPage {
  page_num: number;
  text: string;
}

// Pattern: Date | Description | Amount | Balance
const PATTERN_AMOUNT_BALANCE =
  /(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\s+(.+?)\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})/;
// Pattern: Date | Description | Debit | Credit | Balance (debit/credit optional)
const PATTERN_DEBIT_CREDIT =
  /(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\s+(.+?)\s+([\d,]+\.\d{2})?\s+([\d,]+\.\d{2})?\s+([\d,]+\.\d{2})/;

const TRANSACTION_PATTERNS = [PATTERN_AMOUNT_BALANCE, PATTERN_DEBIT_CREDIT];

export class BankStatementProcessor {
  /** Extract per-page text from PDF bytes. Returns [] when extraction fails. */
  async extractPages(bytes: Uint8Array): Promise<ParsedPage[]> {
    try {
      const pdf = await getDocumentProxy(bytes);
      const { text } = await extractText(pdf, { mergePages: false });
      const pages: ParsedPage[] = [];
      for (let i = 0; i < text.length; i++) {
        if (text[i]) pages.push({ page_num: i + 1, text: text[i] });
      }
      return pages;
    } catch (e) {
      console.error(`pdf_extraction_failed error=${String(e)}`);
      return [];
    }
  }

  /** Parse transactions from a bank statement PDF. */
  async parseTransactions(
    bytes: Uint8Array,
    statementId: string,
  ): Promise<RawTransaction[]> {
    const pages = await this.extractPages(bytes);
    const transactions: RawTransaction[] = [];

    for (const page of pages) {
      // Text parsing (the Python version preferred tables first; with no table
      // extractor available, text parsing runs per page).
      const pageTxns = this.parseText(page.text, statementId, page.page_num);
      transactions.push(...pageTxns);
    }

    console.log(
      `transactions_extracted statement_id=${statementId} count=${transactions.length}`,
    );
    return transactions;
  }

  /** Parse transactions from raw text using the regex patterns. */
  private parseText(
    text: string,
    statementId: string,
    pageNum: number,
  ): RawTransaction[] {
    const transactions: RawTransaction[] = [];

    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      for (const pattern of TRANSACTION_PATTERNS) {
        const match = pattern.exec(trimmed);
        if (match) {
          const groups = match.slice(1);
          if (groups.length >= 3) {
            try {
              const txnDate = parseStatementDate(groups[0] ?? "");
              const desc = (groups[1] ?? "").trim();
              const amount = this.parseAmount(groups[2] ?? "");
              if (txnDate && amount !== null && desc) {
                transactions.push({
                  id: crypto.randomUUID(),
                  statement_id: statementId,
                  statement_page: pageNum,
                  date: txnDate,
                  amount: formatAmount(amount),
                  description: desc,
                  balance: groups.length > 3 ? (groups[3] ?? "") : "",
                  raw: { line: trimmed },
                });
              }
            } catch {
              // swallow, same as the Python version
            }
          }
          break; // first pattern that matches wins
        }
      }
    }

    return transactions;
  }

  /**
   * Parse an amount string: strip commas/$, parentheses → negative.
   * Returns null when unparseable (Python returns None).
   */
  parseAmount(amountStr: string): number | null {
    if (!amountStr) return null;
    let s = amountStr.trim().replaceAll(",", "").replaceAll("$", "");
    if (s.startsWith("(") && s.endsWith(")")) {
      s = "-" + s.slice(1, -1);
    }
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  /**
   * Rule-based categorization. Returns [category, confidence].
   * Ordered keyword rules; first substring hit on the lowercased description
   * wins (identical to the Python rule list order).
   */
  categorizeTransaction(description: string): [string, number] {
    const descLower = description.toLowerCase();

    const rules: Array<[string[], string, number]> = [
      [["salary", "payroll", "wages", "direct dep"], "Payroll", 0.95],
      [["rent", "lease"], "Rent", 0.9],
      [["electric", "power", "utility", "water", "gas"], "Utilities", 0.85],
      [
        ["aws", "azure", "gcp", "digitalocean", "cloudflare", "datadog"],
        "Cloud/Hosting",
        0.9,
      ],
      [["stripe", "square", "paypal", "shopify"], "Payment Processing", 0.85],
      [["insurance", "premium"], "Insurance", 0.8],
      [["loan", "interest", "principal"], "Loan Payment", 0.8],
      [["tax", "irs", "revenue", "cra", "hmrc"], "Tax", 0.85],
      [["transfer", "wire", "ach", "zelle", "venmo"], "Transfer", 0.7],
      [["fee", "charge", "service charge"], "Bank Fees", 0.8],
    ];

    for (const [keywords, category, confidence] of rules) {
      if (keywords.some((kw) => descLower.includes(kw))) {
        return [category, confidence];
      }
    }

    return ["Uncategorized", 0.3];
  }
}
