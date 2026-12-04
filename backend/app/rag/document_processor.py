from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import List, Optional, Dict, Any
from uuid import uuid4
import pdfplumber
import pypdf
import re
import structlog

log = structlog.get_logger()


@dataclass
class DocumentChunk:
    id: str
    content: str
    metadata: Dict[str, Any]
    embedding: Optional[List[float]] = None


class BankStatementProcessor:
    """Extract and parse transactions from bank statement PDFs."""

    # Common patterns for transaction extraction
    DATE_PATTERNS = [
        r"(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})",
        r"(\d{4}[/-]\d{1,2}[/-]\d{1,2})",
        r"([A-Za-z]{3}\s+\d{1,2},?\s+\d{4})",
    ]

    AMOUNT_PATTERN = r"([\d,]+\.\d{2})"

    def __init__(self):
        self.transaction_patterns = [
            # Pattern: Date | Description | Amount | Balance
            re.compile(
                r"(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\s+(.+?)\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})"
            ),
            # Pattern: Date | Description | Debit | Credit | Balance
            re.compile(
                r"(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\s+(.+?)\s+([\d,]+\.\d{2})?\s+([\d,]+\.\d{2})?\s+([\d,]+\.\d{2})"
            ),
        ]

    def extract_text(self, file_path: str) -> List[Dict[str, Any]]:
        """Extract text from PDF, returning pages with text."""
        pages = []
        try:
            with pdfplumber.open(file_path) as pdf:
                for i, page in enumerate(pdf.pages):
                    text = page.extract_text()
                    if text:
                        pages.append({
                            "page_num": i + 1,
                            "text": text,
                            "tables": page.extract_tables(),
                        })
        except Exception as e:
            log.warning("pdfplumber_failed", file=file_path, error=str(e))
            # Fallback to pypdf
            try:
                with open(file_path, "rb") as f:
                    reader = pypdf.PdfReader(f)
                    for i, page in enumerate(reader.pages):
                        text = page.extract_text()
                        if text:
                            pages.append({
                                "page_num": i + 1,
                                "text": text,
                                "tables": [],
                            })
            except Exception as e2:
                log.error("pypdf_failed", file=file_path, error=str(e2))
        return pages

    def parse_transactions(self, file_path: str, statement_id: str) -> List[Dict[str, Any]]:
        """Parse transactions from a bank statement PDF."""
        pages = self.extract_text(file_path)
        transactions = []

        for page in pages:
            # Try table extraction first (more reliable)
            if page["tables"]:
                for table in page["tables"]:
                    txns = self._parse_table(table, statement_id, page["page_num"])
                    transactions.extend(txns)

            # Fallback to text parsing
            if not transactions and page["text"]:
                txns = self._parse_text(page["text"], statement_id, page["page_num"])
                transactions.extend(txns)

        log.info("transactions_extracted", statement_id=statement_id, count=len(transactions))
        return transactions

    def _parse_table(self, table: List[List[str]], statement_id: str, page_num: int) -> List[Dict]:
        """Parse transactions from extracted table."""
        transactions = []
        if not table or len(table) < 2:
            return transactions

        # Find header row
        header_row = None
        for i, row in enumerate(table):
            row_text = " ".join(str(c) for c in row if c).lower()
            if any(kw in row_text for kw in ["date", "description", "amount", "debit", "credit"]):
                header_row = i
                break

        if header_row is None:
            return transactions

        # Find column indices
        headers = [str(c).lower() if c else "" for c in table[header_row]]
        date_col = self._find_col(headers, ["date", "trans date", "transaction date"])
        desc_col = self._find_col(headers, ["description", "details", "memo", "particulars"])
        amount_col = self._find_col(headers, ["amount", "debit", "credit", "value"])
        balance_col = self._find_col(headers, ["balance", "running bal"])

        # Parse data rows
        for row in table[header_row + 1:]:
            if not row or all(not c for c in row):
                continue

            try:
                txn = self._extract_from_row(
                    row, date_col, desc_col, amount_col, balance_col,
                    statement_id, page_num
                )
                if txn:
                    transactions.append(txn)
            except Exception as e:
                log.debug("row_parse_failed", row=row, error=str(e))

        return transactions

    def _find_col(self, headers: List[str], keywords: List[str]) -> Optional[int]:
        for i, h in enumerate(headers):
            if any(kw in h for kw in keywords):
                return i
        return None

    def _extract_from_row(
        self, row: List, date_col: int, desc_col: int,
        amount_col: int, balance_col: Optional[int],
        statement_id: str, page_num: int
    ) -> Optional[Dict]:
        """Extract transaction from a table row."""
        def get_cell(idx: int) -> str:
            if idx is None or idx >= len(row) or not row[idx]:
                return ""
            return str(row[idx]).strip()

        date_str = get_cell(date_col)
        desc = get_cell(desc_col)
        amount_str = get_cell(amount_col)
        balance_str = get_cell(balance_col) if balance_col is not None else ""

        if not date_str or not desc or not amount_str:
            return None

        # Parse date
        txn_date = self._parse_date(date_str)
        if not txn_date:
            return None

        # Parse amount (handle debit/credit)
        amount = self._parse_amount(amount_str)
        if amount is None:
            return None

        return {
            "id": str(uuid4()),
            "statement_id": statement_id,
            "statement_page": page_num,
            "date": txn_date.isoformat(),
            "amount": str(amount),
            "description": desc,
            "balance": balance_str,
            "raw": {str(i): str(c) for i, c in enumerate(row) if c},
        }

    def _parse_text(self, text: str, statement_id: str, page_num: int) -> List[Dict]:
        """Parse transactions from raw text using regex patterns."""
        transactions = []
        lines = text.split("\n")

        for line in lines:
            line = line.strip()
            if not line:
                continue

            for pattern in self.transaction_patterns:
                match = pattern.search(line)
                if match:
                    groups = match.groups()
                    if len(groups) >= 3:
                        try:
                            txn_date = self._parse_date(groups[0])
                            desc = groups[1].strip()
                            amount = self._parse_amount(groups[2])
                            if txn_date and amount is not None and desc:
                                transactions.append({
                                    "id": str(uuid4()),
                                    "statement_id": statement_id,
                                    "statement_page": page_num,
                                    "date": txn_date.isoformat(),
                                    "amount": str(amount),
                                    "description": desc,
                                    "balance": groups[3] if len(groups) > 3 else "",
                                    "raw": {"line": line},
                                })
                        except Exception:
                            pass
                    break

        return transactions

    def _parse_date(self, date_str: str) -> Optional[date]:
        """Parse date from various formats."""
        formats = [
            "%m/%d/%Y", "%m/%d/%y", "%d/%m/%Y", "%d/%m/%y",
            "%Y-%m-%d", "%b %d, %Y", "%b %d %Y", "%d %b %Y",
        ]
        for fmt in formats:
            try:
                return datetime.strptime(date_str.strip(), fmt).date()
            except ValueError:
                continue
        return None

    def _parse_amount(self, amount_str: str) -> Optional[Decimal]:
        """Parse amount, handling parentheses for negative, commas, etc."""
        if not amount_str:
            return None
        s = amount_str.strip().replace(",", "").replace("$", "")
        # Handle parentheses as negative
        if s.startswith("(") and s.endswith(")"):
            s = "-" + s[1:-1]
        try:
            return Decimal(s)
        except Exception:
            return None

    def categorize_transaction(self, description: str, amount: Decimal) -> tuple[str, float]:
        """Simple rule-based categorization. Returns (category, confidence)."""
        desc_lower = description.lower()

        rules = [
            (["salary", "payroll", "wages", "direct dep"], "Payroll", 0.95),
            (["rent", "lease"], "Rent", 0.9),
            (["electric", "power", "utility", "water", "gas"], "Utilities", 0.85),
            (["aws", "azure", "gcp", "digitalocean", "cloudflare", "datadog"], "Cloud/Hosting", 0.9),
            (["stripe", "square", "paypal", "shopify"], "Payment Processing", 0.85),
            (["insurance", "premium"], "Insurance", 0.8),
            (["loan", "interest", "principal"], "Loan Payment", 0.8),
            (["tax", "irs", "revenue", "cra", "hmrc"], "Tax", 0.85),
            (["transfer", "wire", "ach", "zelle", "venmo"], "Transfer", 0.7),
            (["fee", "charge", "service charge"], "Bank Fees", 0.8),
        ]

        for keywords, category, confidence in rules:
            if any(kw in desc_lower for kw in keywords):
                return category, confidence

        return "Uncategorized", 0.3
