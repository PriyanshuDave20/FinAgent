# Oracl — FinOps Reconciliation Agent

Oracl is a **bank-reconciliation agent**: give it a bank statement PDF and a reporting period, and it matches every bank transaction against the company's ERP accounting entries, flags everything that doesn't line up, writes an audit-ready report, and learns patterns it can reuse next time.

No LLM, no API keys, no black box. The entire agent is **deterministic and auditable** — every match has a score, every score has a breakdown, and every step is recorded.

```
Bank statement (PDF) ─┐
                      ├─► Match engine ─► Validate ─► Learn ─► Exceptions ─► Report
ERP entries ──────────┘        ▲              │
                               └── revise ────┘  (up to 3 loops)
```

> The name on the repo is **FinAgent**; the product is **Oracl**.

---

## What it does, in plain language

Every business keeps two lists of money events: what the **bank** says happened, and what the **accounting software (ERP)** thinks happened. They never agree perfectly — typos, late payments, fees, missing entries. Reconciliation is the tedious job of matching the two lists line by line so the books can be trusted.

Oracl does that job automatically:

1. **Reads** the bank statement PDF (text extraction + transaction parsing).
2. **Matches** each bank transaction against ERP entries using a weighted scoring model.
3. **Validates** the result — if the match rate is below target, it enters a bounded revision loop and tries **learned rules** (e.g. "weekend payments clear 2 days later", "rounded amounts").
4. **Flags exceptions** — anything it couldn't confidently match becomes a prioritized list for a human, worst first.
5. **Reports** — match rate, rule performance, recommendations, and a full audit trail of the workflow.
6. **Remembers** — learned rules and per-entity history persist across jobs.

A human only ever deals with the genuinely weird 5%.

## The workflow

A [LangGraph](https://github.com/langchain-ai/langgraphjs) state machine with 10 nodes:

| Node | What it does |
|---|---|
| `initialize` | Sets up the 8 workflow steps, loads long-term memory |
| `extract_bank` | Parses PDF statements → `BankTransaction[]`, categorizes each (payroll, rent, utilities, cloud, …) |
| `extract_erp` | Produces the ERP entries to reconcile against *(simulated in this build — see [Roadmap](#roadmap))* |
| `match` | Runs the match engine: greedy one-to-one assignment, orphan sweep for ERP-only entries |
| `validate` | Compares match rate against target; decides `complete`, `revise`, or `needs_review` |
| `revise` | Derives new match rules from recurring LOW-confidence patterns |
| `detect_exceptions` | Classifies unmatched items by severity (critical > \$10K, high > \$5K, …) |
| `generate_report` | Summary, rule performance, recommendations, audit trail |
| `recommend` | Priority-ranked action list for the reviewer |
| `update_memory` | Persists learned rules + match-rate history |

The validate → revise → match loop runs up to `MAX_REVISION_LOOPS` (default 3) times, then settles.

### The match engine

Three default rules race per bank transaction — the best-scoring ERP candidate wins:

| Rule | Confidence | How it matches |
|---|---|---|
| `exact_match` | 0.95 | Amount + date + reference/counterparty |
| `fuzzy_match` | 0.80 | Amount (± tolerance), date (± 3 days), description similarity |
| `amount_only` | 0.70 | Amount within ± \$1.00, any date |

The fuzzy score is a **weighted blend** (weights: amount 0.35, date 0.25, reference 0.15, counterparty 0.10, description 0.15) of tiered sub-scores:

- **Amount** — exact 1.0 · within 1¢ 0.95 · within \$1 0.7
- **Date** — same day 1.0 · ≤1 day 0.8 · ≤3 days 0.5
- **Reference / counterparty** — equal 1.0 · substring 0.7 · missing → 0 (with unmatched-side penalty)
- **Description** — word-overlap (Jaccard) when > 0.5

Results land in confidence tiers: **HIGH ≥ 0.95 · MEDIUM ≥ 0.85 · LOW ≥ 0.70** · below that, `no_match`.

**Learned rules:** when ≥ 3 LOW-confidence matches share a signature (e.g. date-exact but amount differs by a round number), the agent appends rules like `weekend_offset_match` (0.80) or `rounded_amount_match` (0.75) and persists them for future jobs.

## Quickstart

Zero config — no API keys, no database, no Blob storage. Everything falls back to local files.

```bash
npm install
npm run dev          # http://localhost:3000
```

Then either use the dashboard:

1. Open **http://localhost:3000/dashboard**
2. Click **Upload statement** → pick a PDF → fill in job name / account / period → submit
3. Watch the workflow timeline run; results refresh automatically

…or drive the API directly (see below). To generate a demo statement PDF:

```bash
npm run sample-pdf   # writes sample-statement.pdf (12 transactions)
```

Data lives in `./data/` (`uploads/` for PDFs, `workflows/` for job state, `long-term-memory.json` for learned rules). Add `BLOB_READ_WRITE_TOKEN` to switch persistence to Vercel Blob automatically.

## API

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/health` | Liveness: `{"status":"healthy","service":"finops-reconciliation-agent"}` |
| POST | `/api/reconciliation/jobs` | Upload PDF(s) + metadata, start a job (async via `after()`) |
| GET | `/api/reconciliation/jobs` | List jobs (id, name, status, match rate, created) |
| GET | `/api/reconciliation/jobs/{id}` | Full status: match rate, exceptions, report, recommendations, workflow steps |

**Start a job:**

```bash
curl -X POST http://localhost:3000/api/reconciliation/jobs \
  -F "files=@sample-statement.pdf;type=application/pdf" \
  -F "job_name=June close" \
  -F "account_id=ACC-001" \
  -F "period_start=2026-06-01" \
  -F "period_end=2026-06-30"
# → {"job_id":"…","workflow_id":"…","status":"started","message":"Reconciliation job started. …"}
```

**Poll it:**

```bash
curl http://localhost:3000/api/reconciliation/jobs/{job_id}
```

Jobs run in the background (`after()`), so POST returns immediately. Statuses: `pending → running → completed | needs_review | failed`. `needs_review` means the run finished but the match rate is below target.

## Pages

| Route | What it is |
|---|---|
| `/` | Landing page — product story, live workflow map, scoring walkthrough |
| `/about` | Mission, the problem, operating principles |
| `/dashboard` | Job list with live status polling (3 s while anything is running) |
| `/jobs/{id}` | Match-rate gauge, exceptions by severity, workflow timeline, recommendations |

The UI follows a dark developer-tool design system (see `theme.md`): near-black canvas, glass cards, one electric-blue accent with a cyan gradient, monospace micro-labels, big tight-tracked display headings, and soft blue glows.

## Project structure

```
src/
├── app/                        # Next.js 15 App Router
│   ├── page.tsx                # Landing (RSC)
│   ├── about/page.tsx          # About (RSC)
│   ├── dashboard/page.tsx      # Job dashboard (RSC)
│   ├── jobs/[jobId]/page.tsx   # Job detail (RSC)
│   └── api/                    # Route handlers (health, jobs, jobs/[jobId])
├── components/                 # upload-form, job-list, status-badge, match-rate-gauge,
│                               # exception-list, workflow-timeline, site-chrome
└── lib/
    ├── models/                 # Zod schemas + TS types (reconciliation, workflow)
    ├── memory/                 # Memory interface; local-file + Vercel Blob backends
    ├── storage/                # PDF upload (Blob or local fs)
    ├── pdf/                    # Bank statement processor (unpdf + regex parser)
    └── agent/                  # LangGraph state, graph, runner + 10 node factories
scripts/
└── generate-sample-statement.mjs
tests/                          # Vitest: graph e2e, match scoring, memory, models, …
backend/                        # Original Python FastAPI/LangGraph implementation
                                # (kept as reference; not part of the Next.js app)
```

## Configuration

All optional — defaults work out of the box.

| Variable | Default | Purpose |
|---|---|---|
| `BLOB_READ_WRITE_TOKEN` | — | Enables Vercel Blob persistence (set automatically by `vercel env pull`) |
| `MEMORY_BACKEND` | auto | Force `"blob"` or `"local"` (auto-detects from Blob env vars) |
| `DATA_DIR` | `./data` | Local fallback root for uploads + workflow state |
| `TARGET_MATCH_RATE` | `0.90` | Match rate the validation node aims for |
| `MAX_REVISION_LOOPS` | `3` | Cap on validate → revise → match iterations |
| `INLINE_RUN` | — | `1` = await the whole reconciliation before responding (useful for tests) |

## Tests

```bash
npm test
```

Vitest suites cover the pieces that matter most: the **match scoring function** (highest-risk port, tested directly), graph compile + end-to-end invoke (all steps complete, memory updated), Zod model round-trips, workflow lifecycle, the PDF processor/categorizer, memory persistence (temp dir), and the health route.

## Deploying to Vercel

1. Push to GitHub and import at [vercel.com/new](https://vercel.com/new) — Next.js is auto-detected.
2. Create a Blob store: **Project → Storage → Blob → Connect** (free tier is fine). This makes `BLOB_READ_WRITE_TOKEN` available in all environments.
3. Redeploy. Done.

Notes:

- Job execution uses `after()` (Vercel `waitUntil`), mirroring Python's `BackgroundTasks`. `maxDuration = 300` on the upload route.
- Vercel caps request bodies at **4.5 MB** — keep statements small or split them.
- If a serverless invocation is killed mid-run, a job can remain stuck in `running` (best-effort background execution).
- No Blob credentials → automatic local-file fallback, so `next dev` and `next start` need zero setup.

## Roadmap

- **Real ERP connector** — `extract_erp` currently *simulates* ERP entries (deterministically adds typos, date shifts, orphaned entries) so the engine and UI are fully exercisable. The next integration step is a real source (QuickBooks, Xero, NetSuite, CSV export).
- **Client-direct Blob uploads** to bypass the 4.5 MB request limit.
- **Durable background execution** (Vercel Queues / cron sweeper) for stuck `running` jobs.
- **Richer PDF parsing** — table-layout extraction for messy multi-column statements (the Python version used `pdfplumber`; serverless text-regex is the pragmatic port).

## Origins

Oracl was ported 1:1 from a Python FastAPI + LangGraph implementation (`backend/`, kept for reference) to a fully serverless Next.js 15 app. Same workflow, same scoring, same outputs — different runtime.

Built by **Priyanshu Dave** (infrastructure / workflow engine) and **Hemil Chauhan** (finance domain).
