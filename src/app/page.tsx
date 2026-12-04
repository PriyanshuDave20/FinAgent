import Link from "next/link";
import { existsSync } from "node:fs";
import path from "node:path";
import { SiteFooter, SiteNav } from "@/components/site-chrome";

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
      return "text-emerald-400";
    case "LOW":
      return "text-amber-400";
    case "UNMATCHED":
      return "text-red-400";
  }
}

const STATS = [
  { k: "10", label: "WORKFLOW NODES" },
  { k: "5", label: "FIELDS SCORED" },
  { k: "3", label: "MAX REVISION LOOPS" },
  { k: "90%", label: "TARGET MATCH RATE" },
];

const NODES: Array<{ name: string; desc: string; loop?: boolean }> = [
  { name: "initialize", desc: "Boots the eight-step run and loads long-term memory." },
  { name: "extract_bank", desc: "Parses uploaded PDF statements into typed transactions." },
  { name: "extract_erp", desc: "Pulls the ERP ledger entries for the period." },
  { name: "match", desc: "Scores every bank/ERP pair with weighted field scoring." },
  { name: "validate", desc: "Computes the match rate — revise, or proceed." },
  { name: "revise", desc: "Learns new rules — weekend offsets, rounded amounts — then loops back to match.", loop: true },
  { name: "detect_exceptions", desc: "Classifies unmatched and suspicious items by severity." },
  { name: "generate_report", desc: "Assembles the audit-ready summary." },
  { name: "recommend", desc: "Produces prioritized next actions per exception." },
  { name: "update_memory", desc: "Persists learned rules and patterns for the next run." },
];

const SCORE_ROWS = [
  { field: "amount", detail: "1.00 exact · 0.95 within ±$0.01 · 0.70 within ±$1.00" },
  { field: "date", detail: "1.00 same day · 0.80 within 1 day · 0.50 within 3 days" },
  { field: "reference", detail: "1.00 equal · 0.70 substring · missing side scores 0" },
  { field: "counterparty", detail: "1.00 case-insensitive equal · 0.70 substring" },
  { field: "description", detail: "word-level Jaccard similarity" },
];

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
    <p className="font-mono text-xs tracking-[0.25em] text-emerald-400">
      {children}
    </p>
  );
}

function SectionHeading({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div className="reveal space-y-3">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="max-w-2xl text-3xl font-medium tracking-tight text-zinc-50 sm:text-4xl">
        {title}
      </h2>
    </div>
  );
}

function Hero() {
  return (
    <section className="ledger-bg relative overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/2 h-96 w-[42rem] -translate-x-1/2 rounded-full bg-emerald-500/10 blur-3xl"
      />
      <div className="relative mx-auto grid max-w-6xl gap-14 px-6 pb-24 pt-20 sm:pt-28 lg:grid-cols-12">
        <div className="flex flex-col justify-center lg:col-span-7">
          <Eyebrow>FINOPS RECONCILIATION AGENT</Eyebrow>
          <h1 className="mt-6 text-5xl font-medium leading-[1.05] tracking-tight text-zinc-50 sm:text-6xl lg:text-7xl">
            Bank statements in.
            <br />
            <span className="text-zinc-500">Audit-ready books out.</span>
          </h1>
          <p className="mt-6 max-w-xl text-base leading-relaxed text-zinc-400 sm:text-lg">
            Oracl reconciles uploaded bank statements against your ERP
            ledger — deterministically. Weighted field scoring, a bounded
            self-revision loop, and an exception report a human can act on at
            the end. No black box.
          </p>
          <div className="mt-10 flex flex-wrap items-center gap-4">
            <Link
              href="/dashboard"
              className="rounded-md bg-emerald-400 px-6 py-3 font-mono text-sm font-medium tracking-wider text-[#0a0c0a] transition-colors hover:bg-emerald-300"
            >
              OPEN THE DASHBOARD →
            </Link>
            <a
              href="#workflow"
              className="rounded-md border border-white/15 px-6 py-3 font-mono text-sm tracking-wider text-zinc-300 transition-colors hover:border-white/30 hover:text-zinc-50"
            >
              SEE THE PIPELINE
            </a>
          </div>
        </div>

        {/* Ledger panel */}
        <div className="reveal flex items-center lg:col-span-5">
          <div className="w-full overflow-hidden rounded-lg border border-white/10 bg-[#0d100d] font-mono text-[11px] shadow-2xl shadow-black/50 sm:text-xs">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 text-zinc-500">
              <span className="tracking-widest">MATCH ENGINE</span>
              <span>2024-01 · CHECKING-001</span>
            </div>
            <div className="grid grid-cols-[3.2rem_5.6rem_1fr_3.4rem] gap-x-3 border-b border-white/10 px-4 py-2 text-zinc-600">
              <span>DATE</span>
              <span className="text-right">AMOUNT</span>
              <span className="truncate">DESCRIPTION</span>
              <span className="text-right">SCORE</span>
            </div>
            {LEDGER_ROWS.map((r) => (
              <div
                key={r.date + r.desc}
                className="grid grid-cols-[3.2rem_5.6rem_1fr_3.4rem] items-baseline gap-x-3 border-b border-white/5 px-4 py-2.5 last:border-b-0"
              >
                <span className="text-zinc-500">{r.date}</span>
                <span className="text-right tabular-nums text-zinc-200">{r.amount}</span>
                <span className="flex min-w-0 items-baseline gap-2 truncate">
                  <span className="truncate text-zinc-400">{r.desc}</span>
                  <span className="shrink-0 text-zinc-600">→ {r.erp}</span>
                </span>
                <span className={`text-right tabular-nums ${tierClass(r.tier)}`}>
                  {r.tier === "UNMATCHED" ? r.tier : `${r.score} ${r.tier}`}
                </span>
              </div>
            ))}
            <div className="flex items-center justify-between border-t border-white/10 bg-white/[0.02] px-4 py-3 text-zinc-500">
              <span>
                match_rate <span className="text-zinc-200">83.3%</span>
                {"  "}· revisions <span className="text-zinc-200">1/3</span>
              </span>
              <span className={tierClass("HIGH")}>
                COMPLETED<span className="caret">_</span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Stats() {
  return (
    <section className="border-y border-white/10 bg-white/[0.015]">
      <div className="mx-auto grid max-w-6xl grid-cols-2 divide-x divide-white/10 px-6 lg:grid-cols-4">
        {STATS.map((s) => (
          <div key={s.label} className="px-4 py-8 text-center lg:py-10">
            <p className="font-mono text-3xl tabular-nums text-zinc-50 sm:text-4xl">
              {s.k}
            </p>
            <p className="mt-2 font-mono text-[10px] tracking-[0.2em] text-zinc-500">
              {s.label}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

function Workflow() {
  return (
    <section id="workflow" className="scroll-mt-20">
      <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
        <SectionHeading
          eyebrow="THE PIPELINE"
          title="One pass. Ten nodes. A loop in the middle that fixes itself."
        />
        <p className="reveal mt-4 max-w-2xl text-sm leading-relaxed text-zinc-400 sm:text-base">
          Every run is a LangGraph state machine. Nodes stream state forward;
          when the match rate falls short of target, the validator sends the
          run back through revision — up to three times — before the report
          is sealed.
        </p>

        <ol className="reveal mt-14 space-y-0 border-l border-white/10">
          {NODES.map((node, i) => (
            <li key={node.name} className="relative py-4 pl-10">
              <span
                className={`absolute left-0 top-1/2 h-px w-6 ${
                  node.loop ? "bg-amber-400/60" : "bg-white/15"
                }`}
                aria-hidden
              />
              <span
                className={`absolute -left-[5px] top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full border ${
                  node.loop
                    ? "border-amber-400 bg-amber-400/20"
                    : "border-emerald-400/60 bg-[#0a0c0a]"
                }`}
                aria-hidden
              />
              <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-4">
                <span className="font-mono text-xs text-zinc-600">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span
                  className={`font-mono text-sm tracking-wide ${
                    node.loop ? "text-amber-400" : "text-zinc-100"
                  }`}
                >
                  {node.name}
                  {node.loop && (
                    <span className="ml-3 rounded border border-amber-400/40 px-1.5 py-0.5 text-[10px] tracking-widest text-amber-400">
                      ↺ BACK TO MATCH
                    </span>
                  )}
                </span>
                <span className="text-sm text-zinc-500">{node.desc}</span>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Scoring() {
  return (
    <section id="scoring" className="scroll-mt-20 border-t border-white/10 bg-white/[0.015]">
      <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
        <SectionHeading
          eyebrow="THE SCORING ENGINE"
          title="Every match is a number you can audit."
        />
        <p className="reveal mt-4 max-w-2xl text-sm leading-relaxed text-zinc-400 sm:text-base">
          No neural nets, no vibes. Each bank/ERP pair is scored field by
          field with fixed tiers, combined by the weights on the active match
          rule, and bucketed into three confidence levels.
        </p>

        <div className="reveal mt-14 overflow-hidden rounded-lg border border-white/10">
          {SCORE_ROWS.map((row, i) => (
            <div
              key={row.field}
              className={`grid gap-1 px-5 py-4 sm:grid-cols-12 sm:gap-4 sm:px-6 ${
                i > 0 ? "border-t border-white/10" : ""
              }`}
            >
              <span className="font-mono text-sm text-emerald-400 sm:col-span-3">
                {row.field}
              </span>
              <span className="font-mono text-xs leading-relaxed text-zinc-400 sm:col-span-9 sm:text-sm">
                {row.detail}
              </span>
            </div>
          ))}
          <div className="border-t border-white/10 bg-white/[0.02] px-5 py-4 font-mono text-[11px] leading-relaxed text-zinc-500 sm:px-6">
            weighted per match rule · thresholded at 0.70 · tiers: HIGH ≥ 0.95
            · MEDIUM ≥ 0.85 · LOW ≥ 0.70
          </div>
        </div>
      </div>
    </section>
  );
}

function Founders() {
  return (
    <section id="founders" className="scroll-mt-20 border-t border-white/10 bg-white/[0.015]">
      <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
        <SectionHeading
          eyebrow="THE PEOPLE BEHIND ORACL"
          title="Built by two people who couldn't accept the status quo."
        />
        <div className="mt-14 mx-auto max-w-3xl space-y-6">
          {FOUNDERS.map((f) => {
            const photo = founderPhoto(f.slug);
            return (
              <div
                key={f.slug}
                className="flex flex-col items-start gap-6 rounded-lg border border-white/10 bg-[#0d100d] p-6 sm:flex-row sm:items-center sm:gap-8 sm:p-8"
              >
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={photo}
                    alt={f.name}
                    className="h-28 w-28 shrink-0 rounded-full border border-white/15 object-cover"
                  />
                ) : (
                  <div className="flex h-28 w-28 shrink-0 items-center justify-center rounded-full border border-emerald-400/40 bg-emerald-400/5 font-mono text-2xl tracking-widest text-emerald-300">
                    {f.initials}
                  </div>
                )}
                <div>
                  <h3 className="text-lg font-medium text-zinc-50">{f.name}</h3>
                  <p className="mt-1 font-mono text-[11px] tracking-[0.2em] text-emerald-400">
                    {f.role}
                  </p>
                  <p className="mt-3 text-sm leading-relaxed text-zinc-400">
                    {f.bio}
                  </p>
                  <a
                    href={f.linkedin}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-4 inline-block font-mono text-xs tracking-widest text-zinc-400 transition-colors hover:text-emerald-300"
                  >
                    LINKEDIN ↗
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function Cta() {
  return (
    <section className="border-t border-white/10">
      <div className="reveal mx-auto max-w-6xl px-6 py-28 text-center sm:py-36">
        <h2 className="mx-auto max-w-3xl text-4xl font-medium tracking-tight text-zinc-50 sm:text-5xl">
          Point it at a statement.
        </h2>
        <p className="mx-auto mt-5 max-w-xl text-base text-zinc-400">
          Upload a PDF, get a reconciled ledger with exceptions, priorities,
          and an audit trail — in seconds.
        </p>
        <Link
          href="/dashboard"
          className="mt-10 inline-block rounded-md bg-emerald-400 px-8 py-4 font-mono text-sm font-medium tracking-wider text-[#0a0c0a] transition-colors hover:bg-emerald-300"
        >
          OPEN THE DASHBOARD →
        </Link>
      </div>
    </section>
  );
}

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#0a0c0a] font-display text-zinc-200">
      <SiteNav />
      <main>
        <Hero />
        <Stats />
        <Workflow />
        <Scoring />
        <Founders />
        <Cta />
      </main>
      <SiteFooter />
    </div>
  );
}
