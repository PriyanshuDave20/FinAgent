import Link from "next/link";
import { existsSync } from "node:fs";
import path from "node:path";
import { SiteFooter, SiteNav } from "@/components/site-chrome";
import { AuditLoopDemo } from "@/components/audit-loop-demo";

/* ------------------------------------------------------------------ */
/* Sample ledger data — mirrors the real MatchEngine output format.   */
/* ------------------------------------------------------------------ */

type Tier = "HIGH" | "LOW" | "UNMATCHED";

const LEDGER_ROWS: Array<{
  date: string;
  amount: string;
  desc: string;
  erp: string;
  score: string;
  tier: Tier;
}> = [
  { date: "01-03", amount: "$8,450.00", desc: "PAYROLL RUN 001", erp: "#4471", score: "0.95", tier: "HIGH" },
  { date: "01-05", amount: "$2,300.00", desc: "OFFICE RENT JAN", erp: "#4478", score: "1.00", tier: "HIGH" },
  { date: "01-09", amount: "$6,200.00", desc: "WIRE VENDOR PMT", erp: "—", score: "—", tier: "UNMATCHED" },
  { date: "01-12", amount: "$412.88", desc: "AWS CLOUD SVC", erp: "#4489", score: "0.95", tier: "HIGH" },
  { date: "01-16", amount: "$960.00", desc: "UTILITIES CITY", erp: "#4493", score: "0.80", tier: "LOW" },
  { date: "01-24", amount: "$150.00", desc: "MONTHLY BANK FEE", erp: "#4501", score: "0.95", tier: "HIGH" },
];

function tierClass(tier: Tier): string {
  switch (tier) {
    case "HIGH":
      return "text-ok";
    case "LOW":
      return "text-warn";
    case "UNMATCHED":
      return "text-bad";
  }
}

const STATS = [
  { k: "10", label: "workflow nodes per run" },
  { k: "5", label: "fields scored per match" },
  { k: "3", label: "max revision loops" },
  { k: "90%", label: "target match rate" },
];

const FEATURES = [
  {
    glyph: "⇄",
    title: "Weighted match scoring",
    body: "Amount, date, reference, counterparty and description are scored field by field, then blended by the weights of the active match rule.",
  },
  {
    glyph: "↺",
    title: "Bounded self-revision",
    body: "When the match rate falls short, the agent derives new rules — weekend offsets, rounded amounts — and loops. At most three times, then it hands off.",
  },
  {
    glyph: "✦",
    title: "Deterministic by design",
    body: "No LLM anywhere in the loop. Same inputs produce the same matches, every single time — which is exactly what an audit wants.",
  },
  {
    glyph: "⌨",
    title: "One inbox for exceptions",
    body: "Everything the agent couldn't confidently match lands in a severity-ranked inbox, with the bank and ERP context side by side.",
  },
  {
    glyph: "▤",
    title: "PDF statements in",
    body: "Upload bank statement PDFs directly. Text extraction, ordered date parsing and categorization happen server-side — no spreadsheet surgery.",
  },
  {
    glyph: "◎",
    title: "Audit-ready reports",
    body: "Rule performance, prioritized recommendations, and a step-by-step trail of every node the run passed through. Replayable, field by field.",
  },
];

const STEPS = [
  {
    n: "01",
    title: "Upload",
    body: "Drop in statement PDFs and name the period. The agent boots, loads its long-term memory, and starts extracting transactions.",
  },
  {
    n: "02",
    title: "Reconcile",
    body: "Ten nodes run in sequence: extract, categorize, match, validate. When the match rate falls short of target, the agent rewrites its own rules and loops — bounded, always.",
  },
  {
    n: "03",
    title: "Review",
    body: "You get an exception inbox ranked by severity, with bank and ERP context side by side and a recommended action per item. Three steps. One of them is yours.",
  },
];

const PIPELINE_NODES = [
  "initialize",
  "extract_bank",
  "extract_erp",
  "match",
  "validate",
  "revise",
  "detect_exceptions",
  "generate_report",
  "recommend",
  "update_memory",
];

const SCORE_ROWS = [
  { field: "amount", detail: "1.00 exact · 0.95 within ±$0.01 · 0.70 within ±$1.00" },
  { field: "date", detail: "1.00 same day · 0.80 within 1 day · 0.50 within 3 days" },
  { field: "reference", detail: "1.00 equal · 0.70 substring · missing side scores 0" },
  { field: "counterparty", detail: "1.00 case-insensitive equal · 0.70 substring" },
  { field: "description", detail: "word-level Jaccard similarity" },
];

const COMPARE_ROWS = [
  { feature: "Time per close", sheet: "Days", oracl: "Minutes" },
  { feature: "Learned patterns", sheet: "Forgotten monthly", oracl: "Persist and compound" },
  { feature: "Exception triage", sheet: "Scroll and pray", oracl: "Severity-ranked inbox" },
  { feature: "Audit trail", sheet: "None", oracl: "Every score, every step" },
  { feature: "Consistency", sheet: "Depends who ran it", oracl: "Deterministic" },
];

const PARTNERS = ["CHASE", "BOFA", "AMEX", "WELLS FARGO", "NETSUITE", "QUICKBOOKS", "XERO"];

/* ------------------------------------------------------------------ */
/* Founders. Drop public/founders/<slug>.jpg (or .png/.webp) and the   */
/* circular photo renders automatically; until then, initials show.    */
/* ------------------------------------------------------------------ */

const FOUNDERS = [
  {
    slug: "priyanshu-dave",
    initials: "PD",
    name: "Priyanshu Dave",
    role: "CO-FOUNDER & TECH LEAD",
    bio: "Priyanshu developed Oracl's infrastructure end to end — the workflow engine, the weighted match-scoring core, and the platform the agent runs on. He turns reconciliation's hardest requirement, deterministic and auditable automation, into working software.",
    linkedin: "https://ca.linkedin.com/in/priyanshu-dave62",
  },
  {
    slug: "hemil-chauhan",
    initials: "HC",
    name: "Hemil Chauhan",
    role: "CO-FOUNDER & FINANCE LEAD",
    bio: "Hemil owns Oracl's finance domain — the domain knowledge that decides what the agent learns, how exceptions are classified, and what a controller actually needs from a reconciliation report.",
    linkedin: "https://ca.linkedin.com/in/hemil-chauhan-059504328",
  },
];

function founderPhoto(slug: string): string | null {
  for (const ext of ["jpg", "jpeg", "png", "webp"]) {
    const file = path.join(process.cwd(), "public", "founders", `${slug}.${ext}`);
    if (existsSync(file)) return `/founders/${slug}.${ext}`;
  }
  return null;
}

/* ------------------------------------------------------------------ */

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.25em] text-brand">
      {children}
    </p>
  );
}

function SectionHeading({
  eyebrow,
  title,
  sub,
}: {
  eyebrow: string;
  title: string;
  sub?: string;
}) {
  return (
    <div className="reveal mx-auto max-w-2xl text-center">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="mt-4 text-3xl font-semibold tracking-tight text-fg sm:text-5xl">
        {title}
      </h2>
      {sub && (
        <p className="mt-4 text-base leading-relaxed text-dim">{sub}</p>
      )}
    </div>
  );
}

/* ------------------------------- hero ---------------------------------- */

function ProductShot() {
  return (
    <div className="reveal mx-auto mt-16 max-w-5xl">
      <div className="glow-border glass overflow-hidden rounded-2xl shadow-[0_30px_90px_-40px_rgba(61,139,255,.3)]">
        {/* window chrome */}
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          </div>
          <span className="font-mono text-[11px] text-faint">
            oracl · match engine — june close
          </span>
          <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-soft-brand">
            live
          </span>
        </div>

        <div className="grid gap-0 md:grid-cols-[1fr_240px]">
          {/* ledger */}
          <div className="font-mono text-[11px] sm:text-xs">
            <div className="grid grid-cols-[3.2rem_5.6rem_1fr_4.6rem] gap-x-3 border-b border-line px-4 py-2 text-[10px] uppercase tracking-[0.18em] text-faint">
              <span>Date</span>
              <span className="text-right">Amount</span>
              <span>Description</span>
              <span className="text-right">Score</span>
            </div>
            {LEDGER_ROWS.map((r, i) => (
              <div
                key={r.date + r.desc}
                className="row-in grid grid-cols-[3.2rem_5.6rem_1fr_4.6rem] items-baseline gap-x-3 border-b border-white/[0.04] px-4 py-2.5 last:border-b-0"
                style={{ animationDelay: `${i * 120}ms` }}
              >
                <span className="text-faint">{r.date}</span>
                <span className="text-right tabular-nums text-fg">{r.amount}</span>
                <span className="flex min-w-0 items-baseline gap-2 truncate">
                  <span className="truncate text-dim">{r.desc}</span>
                  <span className="shrink-0 text-faint">→ {r.erp}</span>
                </span>
                <span className={`text-right font-semibold tabular-nums ${tierClass(r.tier)}`}>
                  {r.tier === "UNMATCHED" ? "UNMATCHED" : `${r.score} ${r.tier}`}
                </span>
              </div>
            ))}
            <div className="flex items-center justify-between px-4 py-3 text-faint">
              <span>
                match_rate <span className="font-semibold text-fg">83.3%</span>
                {" · "}revisions <span className="font-semibold text-fg">1/3</span>
              </span>
              <span className="font-semibold text-ok">
                RECONCILED<span className="caret">▍</span>
              </span>
            </div>
          </div>

          {/* agent side panel */}
          <div className="border-t border-line p-4 md:border-l md:border-t-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-faint">
              Agent
            </p>
            <div className="mt-3 rounded-2xl rounded-bl-md bg-brand/20 p-3 text-xs leading-relaxed text-fg">
              Agent handed off to you: 2 exceptions need review — wire VENDOR PMT
              has no ERP match.
              <span className="caret text-brand">▍</span>
            </div>
            <dl className="mt-4 space-y-2.5 font-mono text-[11px]">
              {[
                ["match_rate", "83.3%", "text-fg"],
                ["exceptions", "2", "text-warn"],
                ["revision_loops", "1/3", "text-fg"],
                ["high_confidence", "4", "text-ok"],
              ].map(([k, v, c]) => (
                <div key={k} className="flex items-center justify-between">
                  <dt className="text-faint">{k}</dt>
                  <dd className={`tabular-nums ${c}`}>{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>

      <div className="mt-8 flex flex-col items-center gap-3">
        <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-faint">
          Works with exports from
        </p>
        <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 font-mono text-[11px] text-dim">
          {PARTNERS.map((p) => (
            <span key={p}>{p}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

function Hero() {
  return (
    <section className="aurora grid-bg">
      <div className="mx-auto max-w-6xl px-6 pb-24 pt-24 text-center sm:pt-32">
        <div className="mx-auto max-w-3xl">
          <a
            href="#how"
            className="inline-flex items-center gap-2 rounded-full border border-line bg-white/[0.03] py-1 pl-1 pr-3.5 text-xs text-dim transition-colors hover:border-brand/40 hover:text-fg"
          >
            <span className="rounded-full bg-brand/20 px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-soft-brand">
              New
            </span>
            Bounded self-revision loop is live
          </a>
          <h1 className="mt-8 text-5xl font-semibold leading-[1.02] tracking-[-0.03em] sm:text-7xl">
            <span className="text-gradient">Close the books</span>
            <br />
            <span className="text-fg">in minutes, not days.</span>
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-dim sm:text-lg">
            Oracl reads your bank statements, matches every transaction against
            your ERP ledger, and hands you a prioritized exception list —
            deterministically, with every score on the record.
          </p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
            <Link
              href="/dashboard"
              className="rounded-full bg-white px-6 py-3 text-sm font-semibold text-ink shadow-[0_0_0_1px_rgba(255,255,255,.1),0_6px_24px_-10px_rgba(61,139,255,.45)] transition-colors hover:bg-btn-hover"
            >
              ▶ Start reconciling
            </Link>
            <a
              href="#how"
              className="rounded-full border border-line-2 bg-white/[0.03] px-6 py-3 text-sm text-fg transition-colors hover:bg-white/[0.07]"
            >
              See how it works
            </a>
          </div>
          <p className="mt-5 font-mono text-[11px] text-faint">
            No API keys · No LLM · Every decision auditable
          </p>
        </div>
        <ProductShot />
      </div>
    </section>
  );
}

/* ------------------------------- stats ---------------------------------- */

function Stats() {
  return (
    <section className="border-y border-line bg-panel/40">
      <div className="mx-auto grid max-w-6xl grid-cols-2 divide-line px-6 lg:grid-cols-4 lg:divide-x">
        {STATS.map((s) => (
          <div key={s.label} className="px-4 py-10 text-center">
            <p className="text-gradient text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">
              {s.k}
            </p>
            <p className="mt-2 text-xs text-dim">{s.label}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------ features -------------------------------- */

function Features() {
  return (
    <section id="product" className="scroll-mt-20">
      <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
        <SectionHeading
          eyebrow="PRODUCT"
          title="An agent, not a dashboard."
          sub="Oracl executes the full reconciliation workflow and shows its work. Six things it does that a spreadsheet never will."
        />
        <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div
              key={f.title}
              className="glass reveal rounded-2xl p-6 transition-colors hover:border-brand/30"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-line-2 bg-gradient-to-br from-brand/20 to-transparent text-lg text-soft-brand">
                {f.glyph}
              </div>
              <h3 className="mt-5 text-base font-semibold text-fg">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-dim">{f.body}</p>
            </div>
          ))}
        </div>

        <div className="reveal mx-auto mt-16 max-w-3xl">
          <p className="mb-4 text-center font-mono text-[10px] uppercase tracking-[0.25em] text-faint">
            Watch a sample run
          </p>
          <AuditLoopDemo />
        </div>
      </div>
    </section>
  );
}

/* ---------------------------- how it works ------------------------------ */

function HowItWorks() {
  return (
    <section id="how" className="scroll-mt-20 border-t border-line bg-panel/30">
      <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
        <SectionHeading
          eyebrow="HOW IT WORKS"
          title="Three steps. One of them is yours."
          sub="A LangGraph state machine does the tedium; you handle only what genuinely needs judgment."
        />

        <div className="reveal mt-14 grid gap-10 md:grid-cols-3 md:gap-0">
          {STEPS.map((s, i) => (
            <div
              key={s.n}
              className={`md:px-8 ${i > 0 ? "md:border-l md:border-line" : "md:pl-0"}`}
            >
              <p className="font-mono text-sm font-semibold text-brand">{s.n}</p>
              <h3 className="mt-3 text-xl font-semibold text-fg">{s.title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-dim">{s.body}</p>
            </div>
          ))}
        </div>

        <div className="reveal mx-auto mt-16 max-w-3xl">
          <AuditLoopDemo />
        </div>

        <div className="glass reveal mt-16 rounded-2xl p-5 sm:p-6">
          <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-faint">
            Under the hood
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2 font-mono text-[11px]">
            {PIPELINE_NODES.map((node, i) => (
              <span key={node} className="flex items-center gap-2">
                {i > 0 && <span className="text-faint">→</span>}
                <span
                  className={`rounded-lg border px-2.5 py-1 ${
                    node === "revise"
                      ? "border-warn/30 bg-warn/10 text-warn"
                      : "border-line bg-white/[0.03] text-dim"
                  }`}
                >
                  {node}
                </span>
              </span>
            ))}
          </div>
          <p className="mt-4 text-xs text-faint">
            The <span className="text-warn">revise</span> loop returns to match
            until the target match rate is met — or three attempts are spent.
          </p>
        </div>
      </div>
    </section>
  );
}

/* --------------------------- explainability ----------------------------- */

function Explainability() {
  return (
    <section id="explainability" className="scroll-mt-20 border-t border-line">
      <div className="mx-auto grid max-w-6xl gap-14 px-6 py-24 sm:py-32 lg:grid-cols-2">
        <div className="reveal">
          <Eyebrow>EXPLAINABILITY</Eyebrow>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight text-fg sm:text-5xl">
            Every match is a number you can audit.
          </h2>
          <p className="mt-4 max-w-lg text-base leading-relaxed text-dim">
            No neural nets, no vibes. Each bank/ERP pair is scored field by
            field with fixed tiers, combined by the weights on the active match
            rule, and bucketed into three confidence levels. Auditors can
            replay any job, field by field.
          </p>
          <div className="glass mt-8 rounded-xl p-4 font-mono text-xs leading-relaxed text-dim">
            <pre className="overflow-x-auto whitespace-pre">{`{
  bank_txn:  "#4489 AWS CLOUD SVC  $412.88",
  erp_entry: "INV-2024-0189        $412.88",
  score: 0.95, tier: "HIGH", rule: "exact_match",
  breakdown: { amount: 1.0, date: 1.0,
               reference: 0.8, description: 0.7 }
}`}</pre>
          </div>
        </div>

        <div className="reveal self-center">
          <div className="glass overflow-hidden rounded-2xl">
            {SCORE_ROWS.map((row, i) => (
              <div
                key={row.field}
                className={`grid gap-1 px-5 py-4 sm:grid-cols-12 sm:gap-4 ${
                  i > 0 ? "border-t border-white/[0.04]" : ""
                }`}
              >
                <span className="font-mono text-sm font-semibold text-brand sm:col-span-4">
                  {row.field}
                </span>
                <span className="font-mono text-xs leading-relaxed text-dim sm:col-span-8">
                  {row.detail}
                </span>
              </div>
            ))}
            <div className="border-t border-white/[0.04] px-5 py-4 font-mono text-[11px] leading-relaxed text-faint">
              weighted per match rule · thresholded at 0.70 · tiers: HIGH ≥ 0.95
              · MEDIUM ≥ 0.85 · LOW ≥ 0.70
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------- compare -------------------------------- */

function Compare() {
  return (
    <section className="border-t border-line bg-panel/30">
      <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
        <SectionHeading eyebrow="COMPARE" title="The same job, side by side." />
        <div className="glass reveal mx-auto mt-14 max-w-3xl overflow-hidden rounded-2xl">
          <div className="grid grid-cols-3 border-b border-line px-5 py-3 font-mono text-[10px] uppercase tracking-[0.2em]">
            <span className="text-faint">Capability</span>
            <span className="text-faint">Spreadsheet</span>
            <span className="text-brand">Oracl</span>
          </div>
          {COMPARE_ROWS.map((row, i) => (
            <div
              key={row.feature}
              className={`grid grid-cols-3 gap-2 px-5 py-4 text-sm ${
                i > 0 ? "border-t border-white/[0.04]" : ""
              }`}
            >
              <span className="text-fg">{row.feature}</span>
              <span className="text-faint">{row.sheet}</span>
              <span className="text-fg">{row.oracl}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------- founders ------------------------------- */

function Founders() {
  return (
    <section id="founders" className="scroll-mt-20 border-t border-line">
      <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
        <SectionHeading
          eyebrow="THE PEOPLE BEHIND ORACL"
          title="Built by two people who couldn't accept the status quo."
        />
        <div className="mx-auto mt-14 grid max-w-4xl gap-4 sm:grid-cols-2">
          {FOUNDERS.map((f) => {
            const photo = founderPhoto(f.slug);
            return (
              <div key={f.slug} className="glass reveal rounded-2xl p-6 sm:p-7">
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={photo}
                    alt={f.name}
                    className="h-16 w-16 rounded-full border border-line-2 object-cover"
                  />
                ) : (
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-brand/15 font-mono text-lg font-semibold tracking-widest text-soft-brand">
                    {f.initials}
                  </div>
                )}
                <h3 className="mt-5 text-lg font-semibold text-fg">{f.name}</h3>
                <p className="mt-1 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-brand">
                  {f.role}
                </p>
                <p className="mt-3 text-sm leading-relaxed text-dim">{f.bio}</p>
                <a
                  href={f.linkedin}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-4 inline-block font-mono text-xs text-soft-brand transition-colors hover:text-fg"
                >
                  LinkedIn ↗
                </a>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* --------------------------------- cta ----------------------------------- */

function Cta() {
  return (
    <section className="aurora border-t border-line">
      <div className="reveal mx-auto max-w-6xl px-6 py-28 text-center sm:py-36">
        <h2 className="mx-auto max-w-3xl text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
          <span className="text-gradient">Point it at a statement.</span>
          <br />
          <span className="text-fg">Get audit-ready books back.</span>
        </h2>
        <p className="mx-auto mt-5 max-w-xl text-base text-dim">
          Upload a PDF, get a reconciled ledger with exceptions, priorities,
          and an audit trail — in seconds.
        </p>
        <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
          <Link
            href="/dashboard"
            className="rounded-full bg-white px-6 py-3 text-sm font-semibold text-ink shadow-[0_0_0_1px_rgba(255,255,255,.1),0_6px_24px_-10px_rgba(61,139,255,.45)] transition-colors hover:bg-btn-hover"
          >
            ▶ Start reconciling
          </Link>
          <Link
            href="/about"
            className="rounded-full border border-line-2 bg-white/[0.03] px-6 py-3 text-sm text-fg transition-colors hover:bg-white/[0.07]"
          >
            Read the mission
          </Link>
        </div>
      </div>
    </section>
  );
}

export default function LandingPage() {
  return (
    <div className="min-h-screen font-display text-fg">
      <SiteNav />
      <main>
        <Hero />
        <Stats />
        <Features />
        <HowItWorks />
        <Explainability />
        <Compare />
        <Founders />
        <Cta />
      </main>
      <SiteFooter />
    </div>
  );
}
