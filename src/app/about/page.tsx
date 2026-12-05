import type { Metadata } from "next";
import { SiteFooter, SiteNav } from "@/components/site-chrome";

export const metadata: Metadata = {
  title: "About — Oracl",
  description:
    "Oracl is building the autonomous reconciliation agent for finance teams — deterministic matching, bounded self-revision, and audit-ready reports.",
};

/* ------------------------------------------------------------------ */

const PROBLEM_STATS = [
  { k: "$9B", label: "spent yearly on manual reconciliation labor (US/UK mid-market)" },
  { k: "23%", label: "reconciliation error rate across payment operations" },
  { k: "43%", label: "of mid-market companies run on unreliable cash forecasts" },
  { k: "4h → 15m", label: "monthly review time, from the vision doc's happy path" },
];

const PRINCIPLES = [
  {
    title: "An agent, not a dashboard",
    body: "Oracl executes the full reconciliation workflow — ingest, categorize, match, validate, learn, escalate — as a deterministic state machine. Dashboards show matches; Oracl makes decisions and shows its work.",
  },
  {
    title: "Bounded self-revision",
    body: "When the match rate falls short, the agent rewrites its own matching rules and loops — at most three times, then it stops and asks a human. Guaranteed termination, fully auditable.",
  },
  {
    title: "Explainable by default",
    body: "Every match carries a confidence score, the fields that matched, the fields that didn't, and a plain-English rationale. Auditors can replay any job, field by field. No black box.",
  },
  {
    title: "Learning that compounds",
    body: "Weekend settlement offsets, rounding quirks, entity-specific patterns — once Oracl learns them, they persist to long-term memory and apply to every future run. Match rates climb month over month.",
  },
];

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.25em] text-brand">
      {children}
    </p>
  );
}

export default function AboutPage() {
  return (
    <div className="min-h-screen font-display text-fg">
      <SiteNav />
      <main>
        {/* Mission */}
        <section className="aurora grid-bg">
          <div className="mx-auto max-w-6xl px-6 pb-24 pt-24 sm:pt-32">
            <Eyebrow>ABOUT ORACL</Eyebrow>
            <h1 className="mt-6 max-w-3xl text-4xl font-semibold leading-[1.05] tracking-[-0.03em] sm:text-6xl">
              <span className="text-gradient">Close your books</span>
              <br />
              <span className="text-fg">in hours, not days.</span>
            </h1>
            <p className="mt-6 max-w-2xl text-base leading-relaxed text-dim sm:text-lg">
              Oracl is an autonomous reconciliation agent for finance teams. It
              reads your bank statements, matches every transaction to your ERP,
              explains every exception, and learns your business — so you never
              manually reconcile again.
            </p>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-dim sm:text-lg">
              We started with reconciliation because it&apos;s the highest-pain,
              clearest-ROI wedge in finance operations — and the first step toward
              an operating system for the entire finance back office.
            </p>
          </div>
        </section>

        {/* The problem */}
        <section className="border-y border-line bg-panel/30">
          <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
            <Eyebrow>WHY WE EXIST</Eyebrow>
            <h2 className="mt-4 max-w-2xl text-3xl font-semibold tracking-tight text-fg sm:text-5xl">
              Reconciliation was never a data problem. It&apos;s a judgment workflow.
            </h2>
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-dim sm:text-base">
              Dashboards show matches but don&apos;t make decisions. Rules engines
              are rigid and don&apos;t learn. Exception queues are lists that
              don&apos;t prioritize by business impact. And no system remembers
              that Chase settles two days late on Fridays — so every month, the
              work starts over.
            </p>
            <div className="mt-14 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
              {PROBLEM_STATS.map((s) => (
                <div key={s.label} className="border-t border-line pt-6">
                  <p className="text-gradient text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">
                    {s.k}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-dim">{s.label}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Principles */}
        <section>
          <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
            <Eyebrow>WHAT WE&apos;RE BUILDING</Eyebrow>
            <h2 className="mt-4 max-w-2xl text-3xl font-semibold tracking-tight text-fg sm:text-5xl">
              Four principles, zero black boxes.
            </h2>
            <div className="mt-14 grid gap-4 sm:grid-cols-2">
              {PRINCIPLES.map((p, i) => (
                <div
                  key={p.title}
                  className="glass reveal rounded-2xl p-6 transition-colors hover:border-brand/30 sm:p-8"
                >
                  <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-faint">
                    {String(i + 1).padStart(2, "0")}
                  </p>
                  <h3 className="mt-3 text-base font-semibold text-fg">{p.title}</h3>
                  <p className="mt-3 text-sm leading-relaxed text-dim">{p.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
