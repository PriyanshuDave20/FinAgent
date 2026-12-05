"use client";

import { useState } from "react";
import type { ExceptionItem, Recommendation } from "@/lib/models/reconciliation";

/**
 * Two-pane exception inbox (theme.md): a scrollable list on the left with
 * Open/Done/All filters, a detail pane on the right with side-by-side
 * Bank | ERP tiles and the agent's recommended action.
 */

const SEVERITY_BADGE: Record<string, string> = {
  critical: "bg-bad/15 text-bad ring-bad/30",
  high: "bg-orange-400/10 text-orange-300 ring-orange-400/25",
  medium: "bg-warn/10 text-warn ring-warn/25",
  low: "bg-white/5 text-dim ring-white/10",
};

function SeverityBadge({ severity }: { severity: string }) {
  return (
    <span
      className={`inline-flex rounded-md px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.15em] ring-1 ring-inset ${
        SEVERITY_BADGE[severity] ?? SEVERITY_BADGE.low
      }`}
    >
      {severity}
    </span>
  );
}

type Filter = "open" | "done" | "all";

export function ExceptionInbox({
  exceptions,
  recommendations = [],
}: {
  exceptions: ExceptionItem[];
  recommendations?: Recommendation[];
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(
    exceptions[0]?.id ?? null,
  );

  const filtered = exceptions.filter((e) => {
    if (filter === "all") return true;
    const status = e.status ?? "open";
    return filter === "open" ? status === "open" : status !== "open";
  });
  const selected = exceptions.find((e) => e.id === selectedId) ?? null;
  const selectedRec = selected
    ? recommendations.find((r) => r.exception_id === selected.id)
    : undefined;

  if (exceptions.length === 0) {
    return (
      <p className="text-sm text-dim">
        No exceptions — everything matched. Inbox zero.
      </p>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,380px)_1fr]">
      {/* Left pane: list */}
      <div className="glass overflow-hidden rounded-2xl">
        <div className="flex items-center gap-1 border-b border-line px-3 py-2">
          {(["open", "done", "all"] as Filter[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`rounded-lg px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.15em] transition-colors ${
                filter === f
                  ? "bg-white/[0.06] text-fg"
                  : "text-faint hover:text-dim"
              }`}
            >
              {f}
            </button>
          ))}
          <span className="ml-auto pr-1 font-mono text-[10px] text-faint">
            {filtered.length}
          </span>
        </div>
        <ul className="max-h-[70vh] overflow-y-auto p-2">
          {filtered.map((exc) => {
            const active = exc.id === selectedId;
            return (
              <li key={exc.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(exc.id)}
                  className={`flex w-full items-start gap-3 rounded-lg p-3 text-left transition-colors ${
                    active ? "bg-brand/10" : "hover:bg-white/[0.04]"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <SeverityBadge severity={exc.severity} />
                    </div>
                    <p className="mt-1.5 truncate text-sm text-fg">{exc.reason}</p>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-faint">
                      {exc.bank_txn
                        ? exc.bank_txn.description
                        : exc.erp_entries[0]?.description ?? "no context"}
                    </p>
                  </div>
                  <span className="shrink-0 text-right font-mono text-xs tabular-nums text-fg">
                    {exc.bank_txn
                      ? exc.bank_txn.amount.toFixed(2)
                      : exc.erp_entries[0]
                        ? exc.erp_entries[0].amount.toFixed(2)
                        : "—"}
                  </span>
                </button>
              </li>
            );
          })}
          {filtered.length === 0 && (
            <li className="p-4 text-sm text-faint">Nothing here.</li>
          )}
        </ul>
      </div>

      {/* Right pane: detail */}
      <div className="glass rounded-2xl p-5 sm:p-6">
        {!selected ? (
          <p className="text-sm text-faint">Select an exception to inspect it.</p>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-3">
              <SeverityBadge severity={selected.severity} />
              <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-faint">
                {selected.status ?? "open"}
              </span>
              <span className="ml-auto font-mono text-xs tabular-nums text-fg">
                {selected.bank_txn
                  ? `${selected.bank_txn.amount.toFixed(2)} ${selected.bank_txn.currency}`
                  : selected.erp_entries[0]
                    ? selected.erp_entries[0].amount.toFixed(2)
                    : "—"}
              </span>
            </div>

            <p className="text-base font-semibold text-fg">{selected.reason}</p>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-line bg-white/[0.03] p-4">
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-faint">
                  Bank
                </p>
                {selected.bank_txn ? (
                  <div className="mt-2 space-y-1 text-sm">
                    <p className="text-fg">{selected.bank_txn.description}</p>
                    <p className="font-mono text-xs text-dim">
                      {selected.bank_txn.amount.toFixed(2)}{" "}
                      {selected.bank_txn.currency} · {selected.bank_txn.date}
                    </p>
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-faint">No bank side.</p>
                )}
              </div>
              <div className="rounded-xl border border-line bg-white/[0.03] p-4">
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-faint">
                  ERP
                </p>
                {selected.erp_entries.length > 0 ? (
                  <ul className="mt-2 space-y-1.5">
                    {selected.erp_entries.map((entry, i) => (
                      <li key={i} className="text-sm">
                        <p className="text-fg">{entry.description}</p>
                        <p className="font-mono text-xs text-dim">
                          {entry.amount.toFixed(2)} · {entry.date}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-faint">No ERP side.</p>
                )}
              </div>
            </div>

            {selectedRec && (
              <div className="rounded-xl border border-brand/20 bg-brand/[0.05] p-4">
                <p className="text-sm">
                  <span className="font-semibold text-soft-brand">
                    Recommended action:{" "}
                  </span>
                  <span className="text-dim">{selectedRec.action}</span>
                </p>
                <p className="mt-1.5 font-mono text-[11px] text-faint">
                  priority: {selectedRec.priority} · severity:{" "}
                  {selectedRec.severity} · amount: {selectedRec.amount}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
