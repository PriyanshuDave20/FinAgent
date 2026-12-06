# FinOps Reconciliation Agent - Project State

**Last Updated:** 2026-12-05
**Status:** Next.js app live + Finance suite complete (merged to `main` via PR #3)
**Location:** `C:\Users\priya\FinAgent`

---

## ✅ Baseline Verification

**Verified:** 2026-12-05 (Next.js app)

- **124/124 unit tests pass** across 8 vitest suites (`npx vitest run tests/unit/`)
- `tsc --noEmit`: clean; `npm run build`: clean (all finance + reconciliation routes in the manifest)
- End-to-end smoke test (production build): CSV upload → 6-step pipeline with correct figures → all 3 exports → copilot answer → all pages HTTP 200
- Legacy Python backend (`backend/`) still on disk (9 tests passed 2026-12-03) — superseded by the TypeScript implementation

---

## 🎯 Project Summary

AI-powered agent for automated bank statement reconciliation & exception management.
Built on the **architectural essence** of the ActionPlan workspace operations agent:
LangGraph workflow + RAG + Bounded Revision Planning + Dual Memory.

**Target Pain Point:** Manual bank reconciliation for mid-market companies
- $9B addressable market (300K US/UK companies × $30K/year labor)
- 69% say payment ops cost rises proportionally with volume
- 47% still manually consolidate bank portals for cash visibility

**Finance Suite (added 2026-12-05, PR #3):** a second product surface at `/finance`
for freelancers/solopreneurs — multi-format statement import (PDF/CSV/OFX/QFX/QIF),
business-vs-personal autosorting with deduction flags, subscription/duplicate/
unusual-spend detection, cash-flow forecast, tax set-aside plan with quarterly
dates, year-end export package, and a copilot chat with optional Claude fallback.

---

## 📁 Current File Structure

```
FinAgent/
├── STATE.md                       # ← THIS FILE
├── README.md · PRODUCT_VISION.md · PROJECT_REPORT.txt · theme.md
├── src/                           # Next.js 15 App Router + React 19 — the active product
│   ├── app/
│   │   ├── dashboard/             # Reconciliation dashboard (Oracl)
│   │   ├── jobs/[jobId]/report/   # Printable reconciliation report
│   │   ├── finance/               # Finance suite: / · [jobId] · [jobId]/report (printable)
│   │   └── api/
│   │       ├── finance/jobs/      # POST+GET · [jobId] detail · copilot · export
│   │       ├── reconciliation/jobs/
│   │       └── health/
│   ├── components/                # RSC shells + "use client" islands (finance/, upload forms, palette)
│   ├── lib/
│   │   ├── finance/               # import · runner · classify · detect · cashflow · tax · package · copilot · normalize
│   │   ├── models/finance.ts      # Zod schemas for the finance suite
│   │   ├── memory/                # Vercel Blob | local-file workflow persistence
│   │   ├── pdf/                   # BankStatementProcessor (PDF parsing + categorization)
│   │   └── agent/                 # Reconciliation runner
│   └── ...
├── tests/unit/                    # 8 vitest suites — 124 tests
├── backend/                       # LEGACY Python/FastAPI prototype (superseded, kept for reference)
├── frontend/                      # Untracked personal files (not part of the app)
└── data/                          # Local memory store (gitignored)
```

---

## 🧠 Core Architecture (ActionPlan Essence)

> Items 1–8 describe the original Python prototype (`backend/`), preserved for
> reference. The same essence now lives in the TypeScript app (`src/`), plus the
> Finance Suite (section 💰 below) built directly on it.

### 1. LangGraph State Machine Workflow
**File:** `backend/app/agent/graph.py`
- 10 nodes with conditional edges
- Deterministic, auditable step execution
- State transitions: PENDING → RUNNING → COMPLETED/FAILED/NEEDS_REVIEW

### 2. Bounded Revision Planning (Key Differentiator)
**Files:** `validate_matches.py`, `revise_rules.py`
- Match → Validate → Revise Rules → Match (loop)
- Max 3 revision loops (configurable via `MAX_REVISION_LOOPS`)
- Target match rate threshold: 90% (configurable via `MIN_MATCH_CONFIDENCE`)
- Guarantees termination, prevents infinite loops

### 3. RAG + Document Understanding
**File:** `backend/app/rag/document_processor.py`
- PDF parsing: pdfplumber (tables) + pypdf (text fallback)
- Regex-based transaction extraction from tables & raw text
- Rule-based categorization with confidence scores (10 categories)
- Extensible to LLM-enhanced categorization

### 4. Procedure Extraction → Executable Logic
**Model:** `MatchRule` in `reconciliation.py`
- Codified reconciliation procedures as objects
- Field weights: amount, date, reference, counterparty, description
- Learned patterns persist to long-term memory

### 5. Evidence-Based Matching
**File:** `match_transactions.py`
- Weighted scoring per rule
- One-to-one matching (ERP entry matched at most once)
- Explainable results: confidence, matched_fields, unmatched_fields, explanation
- Three confidence tiers: HIGH (≥0.95), MEDIUM (0.85-0.95), LOW (0.7-0.85)

### 6. Blocker/Exception Detection
**File:** `detect_exceptions.py`
- Auto-create ExceptionItem for no-match & low-confidence
- Severity: critical (>$10K), high (>$5K), medium, low
- Sorted by severity + amount for review prioritization

### 7. Actionable Recommendations
**File:** `recommend_actions.py`
- Per-exception: specific action, priority, reasoning
- Context-aware: missing ERP entry vs missing bank transaction
- Priority: immediate/today/this_week/next_week

### 8. Dual Memory System
**Files:** `memory/interface.py`, `memory/local.py`
- **Short-term:** WorkflowState per job (audit trail, context)
- **Long-term:** Learned patterns, merchant categories, entity patterns
- Persists across jobs; compounds value over time
- Protocol-based (swappable: local → Redis → PostgreSQL)

---

## 💰 Finance Suite Architecture (TypeScript, added 2026-12-05)

**Files:** `src/lib/finance/*`, `src/lib/models/finance.ts`, `src/app/api/finance/*`, `src/app/finance/*`

- **Import** (`lib/finance/import.ts`) — dispatches on extension:
  - PDF → existing `BankStatementProcessor` (amounts trusted as printed)
  - CSV → delimiter auto-detect (`;`/tab/comma), RFC-4180-ish quoting, header
    aliases, debit/credit columns (`amount = credit − debit`); headerless CSVs throw
  - OFX/QFX → v1 (SGML) + v2 (XML) `<STMTTRN>` blocks, FITID external id,
    statement-ending balance attached to the last transaction
  - QIF → `D/T/P/M` records with `^` separators; non-transaction `!Type`
    sections skipped; records before any header accepted
  - **Sign heuristic:** credit-card CSV/QIF exports listing every charge as
    positive get all signs inverted (warning surfaced); banks/OFX trusted as-is
- **Runner** (`lib/finance/runner.ts`) — one WorkflowStep per stage, persisted
  after EVERY stage so the 3s pollers show live progress:
  `parse_statements → classify → detect_patterns → cashflow → tax_plan → package`
  Failure path mirrors `runReconciliation`: status failed + `context.error`
  persisted — a job is never left stuck in "running".
- **Engines:**
  - `classify.ts` — business/personal/unresolved sorting + 11 deduction
    categories (software_saas, home_office, professional_services,
    advertising_marketing, meals 50%, mileage_transport, phone_internet,
    education, equipment, bank_fees, insurance)
  - `detect.ts` — subscriptions (≥3 recurrences, 5% amount tolerance, 6–45 day
    cadence), duplicates (±$0.01 within `DUPLICATE_WINDOW_DAYS`), unusual
    (≥2.5× merchant median, ≥$50, ≥3 history)
  - `cashflow.ts` — monthly in/out buckets + least-squares forecast clamped to
    ±25% of average outflow
  - `tax.ts` — set-aside = net business income × rate; quarterly due dates
    (Apr 15 / Jun 15 / Sep 15 / Jan 15) with weekend→Monday shift
  - `package.ts` — pure builders: transactions.csv, deductions.csv, summary.json
- **Copilot** (`lib/finance/copilot.ts`) — 11-intent deterministic engine with
  cited txn ids; optional Claude fallback (raw Messages API fetch, multi-turn,
  6-turn history, truncated) when `ANTHROPIC_API_KEY` is set
- **Conventions** — signed amounts: positive = money in, negative = money out;
  `is_transfer` excluded from cash flow; no DB — WorkflowState blobs via
  `lib/memory` (Vercel Blob or local files); jobs run via `after()` from
  next/server, or awaited inline when `INLINE_RUN=1`

---

## 📊 Core Data Models

**Finance suite (Zod schemas — `src/lib/models/finance.ts`):**

| Model | Purpose |
|-------|---------|
| `FinanceTransaction` | Signed amount, sort business/personal/unresolved, deductible + category/note, is_transfer, statement_id |
| `SubscriptionFinding` / `DuplicateFinding` / `UnusualFinding` | Detection report rows (CONTEXT_KEYS: subscriptions/duplicates/unusual) |
| `MonthlyFlow` / `ForecastMonth` / `CashFlowSummary` | Monthly buckets + forecast |
| `QuarterlyPayment` / `TaxPlan` | Set-aside + quarterly due dates |
| `FinanceJob` / `FinanceJobListItem` / `FinanceJobDetail` | Job payload + API list/detail shapes |
| `CopilotAnswer` | Answer with cited_txn_ids |
| `WorkflowState` / `WorkflowStep` | Shared state machine (`src/lib/models/workflow.ts`) |

**Legacy backend (Python):**

| Model | File | Purpose |
|-------|------|---------|
| `BankTransaction` / `ERPEntry` | reconciliation.py | Statement lines / ERP records |
| `MatchRule` / `MatchResult` | reconciliation.py | Matching procedure + outcome with evidence |
| `ExceptionItem` | reconciliation.py | Unreconciled item for review |
| `ReconciliationJob` / `ReconciliationReport` | reconciliation.py | Job config/status + final report |

---

## 🔄 Workflow Steps

**Finance pipeline (current, 6 steps — `src/lib/finance/runner.ts`):**
parse_statements → classify → detect_patterns → cashflow → tax_plan → package

**Legacy reconciliation (10 LangGraph nodes, `backend/`):**
INITIALIZE · EXTRACT_BANK · EXTRACT_ERP · MATCH_TRANSACTIONS · VALIDATE_MATCHES ·
REVISE_RULES (bounded loop back to MATCH) · DETECT_EXCEPTIONS · GENERATE_REPORT ·
RECOMMEND_ACTIONS · UPDATE_MEMORY

---

## 🌐 API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/health` | Health check |
| POST | `/api/reconciliation/jobs` | Upload statement PDFs + config → start async reconciliation |
| GET | `/api/reconciliation/jobs/{job_id}` | Status, match rate, exceptions, report |
| GET | `/api/reconciliation/jobs` | List reconciliation jobs |
| POST | `/api/finance/jobs` | Multipart: `files` (statement files: PDF/CSV/OFX/QFX/QIF, ≤4.5 MB each) + `job_name`, `statement_kind` (bank/credit_card), `tax_year`, optional `entity` |
| GET | `/api/finance/jobs` | List finance jobs (newest first) |
| GET | `/api/finance/jobs/{job_id}` | Job detail: steps, transactions, findings, cashflow, tax plan |
| POST | `/api/finance/jobs/{job_id}/copilot` | Body: `{ question, history? }` (≤6 turns) → cited answer |
| GET | `/api/finance/jobs/{job_id}/export?file=transactions\|deductions\|summary` | Year-end package download (409 until the job completes) |

Errors return `{ detail }` JSON (400/404/409/413).

---

## ⚙️ Configuration (.env)

See `.env.example` for the full annotated list. Key variables:

```bash
# Memory (no DB — blob or local file persistence)
BLOB_READ_WRITE_TOKEN=      # Vercel Blob (auto-set in prod); falls back to local files
DATA_DIR=./data             # LocalFileMemory store
MEMORY_BACKEND=             # "blob" | "local" (auto-detected when empty)
INLINE_RUN=1                # Await runners inline instead of after() (tests, local runs)

# Reconciliation
TARGET_MATCH_RATE=0.90
MAX_REVISION_LOOPS=3

# Finance suite
ANTHROPIC_API_KEY=          # Optional — enables the copilot's Claude fallback
ANTHROPIC_MODEL=claude-opus-4-6
TAX_SET_ASIDE_RATE=0.25     # Share of net business income to set aside
DUPLICATE_WINDOW_DAYS=3
SUBSCRIPTION_MIN_OCCURRENCES=3
FORECAST_MONTHS=3
UNUSUAL_RATIO=2.5
```

---

## ✅ What's Working

**Next.js app (current):**
- [x] Full UI per theme.md: dashboard, finance pages, printable reports, command palette, dark developer-tool design system
- [x] Reconciliation flow: upload → async runner → matched ledger → exceptions → printable report
- [x] Finance suite (PR #3): multi-format statement import (PDF/CSV/OFX/QFX/QIF) with credit-card sign heuristic
- [x] Autosort business vs personal + deduction flags (11 categories)
- [x] Subscriptions, duplicate charges, unusual spend detection
- [x] Cash flow (in vs out) + 3-month trend forecast
- [x] Tax set-aside suggestion + quarterly payment dates
- [x] Year-end export package (transactions.csv / deductions.csv / summary.json)
- [x] Copilot: deterministic engine + optional multi-turn Claude fallback
- [x] 124 unit tests; typecheck + production build clean; end-to-end smoke test passed

**Legacy Python backend (superseded, still passing):**
- [x] LangGraph 10-node workflow, bounded revision loop, evidence-based matching, exception detection, recommendations, dual memory, FastAPI endpoints, 9 tests

---

## ❌ What's NOT Done

### Reconciliation roadmap (unchanged)
- [ ] ERP integrations (NetSuite, QuickBooks, Xero) — ERP side still mocked
- [ ] Production hardening: auth (single-tenant today), durable job queue, PostgreSQL/Redis memory, observability
- [ ] LLM enhancement: categorization, match explanations, natural-language rules
- [ ] Multi-entity & intercompany
- [ ] AR/AP-aging-based cash forecasting (current finance forecast is trend-based)

### Finance suite next steps
- [ ] Multi-currency (parsers handle $ £ € symbols but no FX conversion)
- [ ] Reconcile imported statements against the books (ledger matching)
- [ ] Bank feeds / auto-refresh (manual upload only)

---

## 🐛 Known Technical Debt

1. **ERP extraction is mocked** — reconciliation matches against synthetic entries
2. **No authentication** — single-tenant by design; add auth before going multi-tenant
3. **Job execution is not durable** — `after()` on Vercel / awaited inline locally; no queue or retry
4. **Single-currency** — finance parsers strip $ £ € symbols but do no conversion
5. **Headerless CSV statements throw** — positional guessing rejected deliberately (financial data)
6. **`monthly_subscription_total`** is recomputed in detail/export routes rather than persisted under its own context key
7. **Audit trail** stored in workflow context, not a separate immutable log
8. **Legacy `backend/`** kept in repo but unmaintained — archive or delete eventually

---

## 🧪 Running Tests

```bash
npx vitest run tests/unit/                        # all 8 suites — 124 tests
npx vitest run tests/unit/finance-runner.test.ts  # single suite
npx tsc --noEmit                                  # typecheck
```

Legacy backend: `cd backend && uv sync --extra test && uv run pytest tests/ -v`

---

## 🚀 Running the App

```bash
npm run dev                   # http://localhost:3000
npm run build && npm start    # production
```

Health: `/api/health` · Reconciliation: `/dashboard` · Finance suite: `/finance`

---

## 📈 Monetization Target

| Tier | Price | Target |
|------|-------|--------|
| Per-statement | $5-10/statement | Volume play |
| Per-seat SaaS | $200-500/month/user | 10 customers |
| Enterprise | $2-5K/month | 2-3 customers |

**Goal:** $240K ARR (10 mid-market × $2K/month) = solo dev sustainable

---

## 🔑 Key Architectural Insight

> **Reconciliation is not a "dashboard problem" but a "workflow problem"**
> requiring deterministic orchestration, explainable matching, bounded learning
> loops, and human-in-the-loop exception handling — exactly what the ActionPlan
> architecture provides.

The same architecture extends to other finance pain points — two are now built:
1. ~~Cash flow forecasting~~ → shipped in the Finance Suite (trend-based, clamped)
2. ~~Self-employed tax prep~~ → shipped in the Finance Suite (set-aside + quarterlies + year-end package)
3. Multi-entity intercompany reconciliation
4. Payment operations exception management
5. Financial close orchestration

---

## 📝 For the Next Agent

**Start here:**
1. Read `README.md` (product) + `theme.md` (design system)
2. `src/lib/models/finance.ts` — every finance Zod schema + CONTEXT_KEYS
3. `src/lib/finance/runner.ts` — the 6-step pipeline pattern (mirror it for new workflows)
4. `src/lib/finance/import.ts` — parser contract (`parseStatementTransactions`)
5. Tests in `tests/unit/` — patterns for engine and route testing (hermetic `DATA_DIR`, mocked parsers)

**Key files to understand:**
- `src/lib/finance/runner.ts` - orchestration + failure persistence pattern
- `src/lib/models/finance.ts` - all finance domain models
- `src/lib/finance/import.ts` - multi-format statement parsing
- `src/lib/memory/` - Vercel Blob | local-file persistence
- `src/lib/agent/runner.ts` - reconciliation runner
- `src/lib/pdf/bank-statement-processor.ts` - PDF parsing + categorization

**Configuration:** Copy `.env.example` to `.env`. `ANTHROPIC_API_KEY` enables the
copilot's Claude fallback; everything works without it. Set `INLINE_RUN=1` for
deterministic local/test runs.
