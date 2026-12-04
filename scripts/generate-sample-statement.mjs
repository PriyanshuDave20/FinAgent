/**
 * Dev-only helper: writes a minimal but valid text PDF bank statement to
 * ./sample-statement.pdf so the pipeline can be exercised locally.
 *
 * Usage: npm run sample-pdf
 */
import { writeFile } from "node:fs/promises";

const TRANSACTIONS = [
  ["01/15/2024", "AWS Cloud Services", "1,234.56", "10,000.00"],
  ["01/16/2024", "PAYROLL DIRECT DEP ACME", "25,000.00", "35,000.00"],
  ["01/17/2024", "OFFICE RENT JANUARY", "3,500.00", "31,500.00"],
  ["01/18/2024", "STRIPE PAYOUT", "8,900.00", "40,400.00"],
  ["01/19/2024", "ELECTRIC UTILITY BILL", "412.33", "39,987.67"],
  ["01/22/2024", "WIRE TRANSFER VENDOR", "6,200.00", "33,787.67"],
  ["01/23/2024", "INSURANCE PREMIUM Q1", "1,850.00", "31,937.67"],
  ["01/24/2024", "BANK SERVICE FEE", "45.00", "31,892.67"],
  ["01/25/2024", "LOAN INTEREST PAYMENT", "990.10", "30,902.57"],
  ["01/26/2024", "TAX PAYMENT IRS", "4,300.00", "26,602.57"],
  ["01/29/2024", "WATER UTILITY", "210.75", "26,391.82"],
  ["01/30/2024", "VENMO TRANSFER", "120.00", "26,271.82"],
];

function esc(s) {
  return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

const lines = [
  "FIRST NATIONAL BANK - BUSINESS CHECKING",
  "Statement Period: 01/01/2024 - 01/31/2024",
  "Account: CHECKING-001",
  "",
  "Date        Description                Amount     Balance",
  ...TRANSACTIONS.map(
    ([d, desc, amt, bal]) => `${d.padEnd(12)}${desc.padEnd(27)}${amt.padStart(10)}${bal.padStart(13)}`,
  ),
].join("\n");

// Minimal single-page PDF with one Helvetica text block
const content = `BT /F1 9 Tf 12 TL 36 760 Td (${esc(lines).replace(/\n/g, ") Tj T* (")}) Tj ET`;

const objects = [
  "<< /Type /Catalog /Pages 2 0 R >>",
  "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
  "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
  "<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>",
  `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
];

let pdf = "%PDF-1.4\n";
const offsets = [];
let pos = pdf.length;
for (let i = 0; i < objects.length; i++) {
  offsets.push(pos);
  pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  pos = pdf.length;
}
const xrefStart = pos;
pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
for (const off of offsets) pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

await writeFile("sample-statement.pdf", pdf, "latin1");
console.log("Wrote sample-statement.pdf (12 transactions)");
