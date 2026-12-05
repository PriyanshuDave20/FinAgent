"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { JobStatusPayload } from "@/lib/status";
import type {
  ERPEntry,
  BankTransaction,
  ExceptionItem,
  MatchResult,
  ReconciliationReport,
  Recommendation,
} from "@/lib/models/reconciliation";
import { AppShell } from "@/components/app-shell";
import { StatusBadge } from "./status-badge";
import { MatchRateGauge } from "./match-rate-gauge";
import { ExceptionInbox } from "./exception-list";
import { WorkflowTimeline } from "./workflow-timeline";

/**
 * Job workspace. Starts with server-rendered data and polls the status API
 * while the job is still running. Tabs: Overview · Exceptions · Audit trail.
 */
type Tab = "overview" | "exceptions" | "ledger" | "audit";

const TIER_TEXT: Record<string, string> = {
  high: "text-ok",
  medium: "text-soft-brand",
  low: "text-warn",
  no_match: "text-bad",
};

type TierFilter = "all" | "high" | "medium" | "low" | "unmatched";

export function JobDetail({ initial }: { initial: JobStatusPayload }) {
  const [status, setStatus] = useState(initial);
  const [tab, setTab] = useState<Tab>("overview");

  const active = status.status === "running" || status.status === "pending";

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/reconciliation/jobs/${status.job_id}`);
        if (res.ok) setStatus((await res.json()) as JobStatusPayload);
      } catch {
        // keep polling; transient network errors are fine
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [active, status.job_id]);

  const [tierFilter, setTierFilter] = useState<TierFilter>("all");
  const [query, setQuery] = useState("");

  const report = status.report as ReconciliationReport | null;
  const exceptions = (report?.exceptions ?? []) as ExceptionItem[];
  const recommendations = (status.recommendations ?? []) as Recommendation[];
  const matches = (status.matches ?? []) as MatchResult[];
  const bankTransactions = (status.bank_transactions ?? []) as BankTransaction[];
  const erpEntries = (status.erp_entries ?? []) as ERPEntry[];
  const summary = (report?.summary ?? {}) as Record<string, unknown>;
  const meta = [
    typeof summary.period === "string" ? summary.period : null,
    typeof summary.account === "string" ? summary.account : null,
    typeof summary.entity === "string" && summary.entity !== "null"
      ? summary.entity
      : null,
  ].filter(Boolean);

  const tabs: Array<{ id: Tab; label: string; count?: number; warn?: boolean }> = [
    { id: "overview", label: "Overview" },
    { id: "exceptions", label: "Exceptions", count: exceptions.length, warn: exceptions.length > 0 },
    { id: "ledger", label: "Matched ledger", count: matches.length },
    { id: "audit", label: "Audit trail" },
  ];

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header */}
        <header className="space-y-3">
          <Link
            href="/dashboard"
            className="inline-block text-sm text-dim transition-colors hover:text-fg"
          >
            ← Reconciliations
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="truncate text-2xl font-semibold tracking-tight text-fg sm:text-3xl">
              {status.job_id.slice(0, 8)}
            </h1>
            <StatusBadge status={status.status} />
            <span className="rounded-md bg-brand/20 px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.15em] text-soft-brand">
              Demo data
            </span>
            <Link
              href={`/jobs/${status.job_id}/report`}
              className="ml-auto rounded-full border border-line-2 bg-white/[0.03] px-4 py-1.5 text-xs text-fg transition-colors hover:bg-white/[0.07]"
            >
              Export report ↗
            </Link>
          </div>
          {meta.length > 0 && (
            <p className="font-mono text-[11px] text-faint">{meta.join(" · ")}</p>
          )}
        </header>

        {status.error && (
          <div className="rounded-xl border border-bad/30 bg-bad/[0.07] px-4 py-3 text-sm">
            <span className="font-semibold text-bad">Run failed: </span>
            <span className="text-dim">{status.error}</span>
          </div>
        )}

        {active && (
          <div className="glow-border glass rounded-2xl p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-brand" aria-hidden />
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-soft-brand">
                Agent working
              </p>
              <span className="ml-auto font-mono text-[11px] text-faint">
                polling every 3s
              </span>
            </div>
            <div className="mt-4">
              <WorkflowTimeline steps={status.workflow_steps} />
            </div>
          </div>
        )}

        {!active && (
          <>
            {status.review_reason && !status.error && (
              <div className="rounded-xl border border-warn/20 bg-warn/[0.05] px-4 py-3 text-sm">
                <span className="font-semibold text-warn">
                  Agent handed off to you:{" "}
                </span>
                <span className="text-dim">{status.review_reason}</span>
              </div>
            )}

            {/* Tabs */}
            <div className="border-b border-line">
              <div className="flex gap-6">
                {tabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`relative pb-3 text-sm transition-colors ${
                      tab === t.id ? "text-fg" : "text-faint hover:text-dim"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      {t.label}
                      {typeof t.count === "number" && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                            t.warn ? "bg-warn/10 text-warn" : "bg-white/[0.06] text-dim"
                          }`}
                        >
                          {t.count}
                        </span>
                      )}
                    </span>
                    {tab === t.id && (
                      <span className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-brand" />
                    )}
                  </button>
                ))}
              </div>
            </div>

            {tab === "overview" && (
              <div className="space-y-4">
                <div className="grid gap-4 lg:grid-cols-[auto_1fr]">
                  <div className="glass flex items-center justify-center rounded-2xl p-6">
                    <MatchRateGauge rate={status.match_rate} />
                  </div>
                  <div className="glass rounded-2xl p-6">
                    <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-faint">
                      Run summary
                    </p>
                    <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
                      {Object.entries(summary).map(([key, value]) => (
                        <div key={key}>
                          <dt className="font-mono text-[10px] uppercase tracking-[0.15em] text-faint">
                            {key.replace(/_/g, " ")}
                          </dt>
                          <dd className="mt-0.5 font-medium tabular-nums text-fg">
                            {String(value)}
                          </dd>
                        </div>
                      ))}
                      <div>
                        <dt className="font-mono text-[10px] uppercase tracking-[0.15em] text-faint">
                          exceptions
                        </dt>
                        <dd
                          className={`mt-0.5 font-medium tabular-nums ${
                            status.exceptions_count > 0 ? "text-warn" : "text-fg"
                          }`}
                        >
                          {status.exceptions_count}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>

                <section className="glass rounded-2xl p-6">
                  <h2 className="text-base font-semibold text-fg">Recommendations</h2>
                  {recommendations.length === 0 ? (
                    <p className="mt-3 text-sm text-dim">No recommendations yet.</p>
                  ) : (
                    <ul className="mt-4 space-y-2">
                      {recommendations.map((rec) => (
                        <li
                          key={rec.exception_id}
                          className="row-in rounded-xl border border-line bg-white/[0.03] p-3.5"
                        >
                          <p className="text-sm text-fg">{rec.action}</p>
                          <p className="mt-1 font-mono text-[11px] text-faint">
                            priority: {rec.priority} · severity: {rec.severity} ·
                            amount: {rec.amount}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            )}

            {tab === "exceptions" && (
              <ExceptionInbox exceptions={exceptions} recommendations={recommendations} />
            )}

            {tab === "ledger" && <MatchedLedger matches={matches} bankTransactions={bankTransactions} erpEntries={erpEntries} tierFilter={tierFilter} setTierFilter={setTierFilter} query={query} setQuery={setQuery} />}

            {tab === "audit" && (
              <div className="glass rounded-2xl p-6">
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-faint">
                  Audit trail
                </p>
                <div className="mt-4">
                  <WorkflowTimeline steps={status.workflow_steps} />
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}

const TIER_FILTERS: Array<{ id: TierFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "high", label: "High" },
  { id: "medium", label: "Medium" },
  { id: "low", label: "Low" },
  { id: "unmatched", label: "Unmatched" },
];

function MatchedLedger({
  matches,
  bankTransactions,
  erpEntries,
  tierFilter,
  setTierFilter,
  query,
  setQuery,
}: {
  matches: MatchResult[];
  bankTransactions: BankTransaction[];
  erpEntries: ERPEntry[];
  tierFilter: TierFilter;
  setTierFilter: (t: TierFilter) => void;
  query: string;
  setQuery: (q: string) => void;
}) {
  const bankById = new Map(bankTransactions.map((t) => [t.id, t]));
  const erpById = new Map(erpEntries.map((e) => [e.id, e]));

  const filtered = matches
    .filter((m) => {
      if (tierFilter === "all") return true;
      if (tierFilter === "unmatched") return m.confidence_level === "no_match";
      return m.confidence_level === tierFilter;
    })
    .filter((m) => {
      if (!query) return true;
      const q = query.toLowerCase();
      const bank = bankById.get(m.bank_txn_id);
      return (
        (bank?.description ?? "").toLowerCase().includes(q) ||
        m.explanation.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => b.confidence - a.confidence);

  return (
    <div className="space-y-4">
      {/* Filter row */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          {TIER_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setTierFilter(f.id)}
              className={`rounded-lg px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.15em] transition-colors ${
                tierFilter === f.id
                  ? "bg-white/[0.06] text-fg"
                  : "text-faint hover:text-dim"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search descriptions or explanations…"
          className="ml-auto w-full max-w-xs rounded-xl border border-line-2 bg-ink/60 px-3 py-1.5 text-sm text-fg placeholder:text-faint focus:border-brand/60 focus:outline-none"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="glass rounded-2xl p-8 text-center text-sm text-dim">
          No matches in this view.
        </div>
      ) : (
        <div className="glass overflow-hidden rounded-2xl">
          {filtered.map((m, i) => {
            const bank = bankById.get(m.bank_txn_id);
            const erps = m.erp_entry_ids
              .map((id) => erpById.get(id))
              .filter((e): e is ERPEntry => Boolean(e));
            return (
              <details
                key={m.bank_txn_id + i}
                className={`group px-4 py-3 ${i > 0 ? "border-t border-white/[0.04]" : ""}`}
              >
                <summary className="grid cursor-pointer list-none grid-cols-[3.4rem_1fr_6rem_5rem] items-baseline gap-x-3 font-mono text-xs sm:grid-cols-[4rem_1fr_7rem_5.6rem]">
                  <span className="text-faint">{bank?.date ?? "—"}</span>
                  <span className="min-w-0 truncate text-fg">
                    {bank?.description ?? "bank txn missing"}
                  </span>
                  <span className="text-right tabular-nums text-dim">
                    {bank ? bank.amount.toFixed(2) : "—"}
                  </span>
                  <span
                    className={`text-right font-semibold tabular-nums ${
                      TIER_TEXT[m.confidence_level] ?? "text-faint"
                    }`}
                  >
                    {m.confidence_level === "no_match"
                      ? "UNMATCHED"
                      : `${m.confidence.toFixed(2)} ${m.confidence_level.toUpperCase()}`}
                  </span>
                </summary>
                <div className="mt-2.5 ml-[calc(3.4rem+0.75rem)] font-mono text-[11px] leading-relaxed text-dim sm:ml-[calc(4rem+0.75rem)]">
                  <p>{m.explanation}</p>
                  <p className="mt-1 text-faint">
                    rule: {m.rule_id ?? "—"} · matched:{" "}
                    {m.matched_fields.join(", ") || "—"} · unmatched:{" "}
                    {m.unmatched_fields.join(", ") || "—"}
                  </p>
                  {erps.length > 0 && (
                    <p className="mt-1 text-faint">
                      ERP:{" "}
                      {erps
                        .map(
                          (e) =>
                            `${e.description} ${e.amount.toFixed(2)} (${e.date})`,
                        )
                        .join(" | ")}
                    </p>
                  )}
                </div>
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
}
