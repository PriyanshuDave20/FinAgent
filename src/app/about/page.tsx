import type { Metadata } from "next";
import { existsSync } from "node:fs";
import path from "node:path";
import { SiteFooter, SiteNav } from "@/components/site-chrome";

export const metadata: Metadata = {
  title: "About — Oracl",
  description:
    "Oracl is building the autonomous reconciliation agent for finance teams — deterministic matching, bounded self-revision, and audit-ready reports.",
};

/* ------------------------------------------------------------------ */
/* Founder photos: drop public/founders/<slug>.jpg (or .png/.webp)     */
/* and they render automatically; until then, initials avatars show.  */
/* ------------------------------------------------------------------ */

function founderPhoto(slug: string): string | null {
  for (const ext of ["jpg", "jpeg", "png", "webp"]) {
    const file = path.join(process.cwd(), "public", "founders", `${slug}.${ext}`);
    if (existsSync(file)) return `/founders/${slug}.${ext}`;
  }
  return null;
}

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

const FOUNDERS = [
  {
    slug: "priyanshu-dave",
    initials: "PD",
    name: "Priyanshu Dave",
    role: "Co-founder — Engineering",
    bio: "Computer Science undergraduate at the University of Alberta and the builder behind Oracl's core: the LangGraph workflow engine, the weighted match-scoring engine, and the platform itself. A habitual hackathon builder with a public portfolio of shipped software.",
    linkedin: "https://ca.linkedin.com/in/priyanshu-dave62",
    extra: { label: "GitHub", url: "https://github.com/PriyanshuDave20" },
  },
  {
    slug: "hemil-chauhan",
    initials: "HC",
    name: "Hemil Chauhan",
    role: "Co-founder — Product & Growth",
    bio: "Student at the University of Alberta and Oracl's co-founder on the product side — translating controller pain into product direction, from exception-review UX to the accounting-firm channel.",
    linkedin: "https://ca.linkedin.com/in/hemil-chauhan-059504328",
  },
];

function FounderAvatar({ slug, initials }: { slug: string; initials: string }) {
  const photo = founderPhoto(slug);
  if (photo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photo}
        alt={initials}
        className="h-24 w-24 rounded-full border border-white/15 object-cover"
      />
    );
  }
  return (
    <div className="flex h-24 w-24 items-center justify-center rounded-full border border-emerald-400/40 bg-emerald-400/5 font-mono text-2xl tracking-widest text-emerald-300">
      {initials}
    </div>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="font-mono text-xs tracking-[0.25em] text-emerald-400">
      {children}
    </p>
  );
}

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-[#0a0c0a] font-display text-zinc-200">
      <SiteNav />
      <main>
        {/* Mission */}
        <section className="ledger-bg relative overflow-hidden">
          <div
            aria-hidden
            className="pointer-events-none absolute -top-40 left-1/2 h-96 w-[42rem] -translate-x-1/2 rounded-full bg-emerald-500/10 blur-3xl"
          />
          <div className="relative mx-auto max-w-6xl px-6 pb-20 pt-20 sm:pt-28">
            <Eyebrow>ABOUT ORACL</Eyebrow>
            <h1 className="mt-6 max-w-3xl text-4xl font-medium leading-[1.08] tracking-tight text-zinc-50 sm:text-6xl">
              Close your books in hours, not days.
            </h1>
            <p className="mt-6 max-w-2xl text-base leading-relaxed text-zinc-400 sm:text-lg">
              Oracl is an autonomous reconciliation agent for finance teams. It
              reads your bank statements, matches every transaction to your ERP,
              explains every exception, and learns your business — so you never
              manually reconcile again.
            </p>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-zinc-400 sm:text-lg">
              We started with reconciliation because it&apos;s the highest-pain,
              clearest-ROI wedge in finance operations — and the first step toward
              an operating system for the entire finance back office.
            </p>
          </div>
        </section>

        {/* The problem */}
        <section className="border-y border-white/10 bg-white/[0.015]">
          <div className="mx-auto max-w-6xl px-6 py-20">
            <Eyebrow>WHY WE EXIST</Eyebrow>
            <h2 className="mt-3 max-w-2xl text-3xl font-medium tracking-tight text-zinc-50 sm:text-4xl">
              Reconciliation was never a data problem. It&apos;s a judgment workflow.
            </h2>
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-zinc-400 sm:text-base">
              Dashboards show matches but don&apos;t make decisions. Rules engines
              are rigid and don&apos;t learn. Exception queues are lists that
              don&apos;t prioritize by business impact. And no system remembers
              that Chase settles two days late on Fridays — so every month, the
              work starts over.
            </p>
            <div className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
              {PROBLEM_STATS.map((s) => (
                <div key={s.label} className="border-t border-white/10 pt-5">
                  <p className="font-mono text-2xl tabular-nums text-emerald-400 sm:text-3xl">
                    {s.k}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-500">
                    {s.label}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Principles */}
        <section>
          <div className="mx-auto max-w-6xl px-6 py-20 sm:py-28">
            <Eyebrow>WHAT WE&apos;RE BUILDING</Eyebrow>
            <h2 className="mt-3 max-w-2xl text-3xl font-medium tracking-tight text-zinc-50 sm:text-4xl">
              Four principles, zero black boxes.
            </h2>
            <div className="mt-12 grid gap-px overflow-hidden rounded-lg border border-white/10 bg-white/10 sm:grid-cols-2">
              {PRINCIPLES.map((p) => (
                <div key={p.title} className="bg-[#0d100d] p-6 sm:p-8">
                  <h3 className="text-base font-medium text-zinc-50">{p.title}</h3>
                  <p className="mt-3 text-sm leading-relaxed text-zinc-400">
                    {p.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Co-founders */}
        <section className="border-t border-white/10 bg-white/[0.015]">
          <div className="mx-auto max-w-6xl px-6 py-20 sm:py-28">
            <Eyebrow>THE PEOPLE BEHIND ORACL</Eyebrow>
            <h2 className="mt-3 text-3xl font-medium tracking-tight text-zinc-50 sm:text-4xl">
              Co-founders
            </h2>
            <div className="mt-12 grid gap-6 lg:grid-cols-2">
              {FOUNDERS.map((f) => (
                <div
                  key={f.slug}
                  className="flex flex-col gap-6 rounded-lg border border-white/10 bg-[#0d100d] p-6 sm:flex-row sm:p-8"
                >
                  <FounderAvatar slug={f.slug} initials={f.initials} />
                  <div>
                    <h3 className="text-lg font-medium text-zinc-50">{f.name}</h3>
                    <p className="mt-1 font-mono text-[11px] tracking-[0.2em] text-emerald-400">
                      {f.role.toUpperCase()}
                    </p>
                    <p className="mt-3 text-sm leading-relaxed text-zinc-400">
                      {f.bio}
                    </p>
                    <div className="mt-4 flex items-center gap-5 font-mono text-xs tracking-widest">
                      <a
                        href={f.linkedin}
                        target="_blank"
                        rel="noreferrer"
                        className="text-zinc-400 transition-colors hover:text-emerald-300"
                      >
                        LINKEDIN ↗
                      </a>
                      {f.extra && (
                        <a
                          href={f.extra.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-zinc-400 transition-colors hover:text-emerald-300"
                        >
                          {f.extra.label.toUpperCase()} ↗
                        </a>
                      )}
                    </div>
                  </div>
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
