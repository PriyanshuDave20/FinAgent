"use client";

import { useMemo, useState } from "react";
import type { FinanceTransaction } from "@/lib/models/finance";
import { fmtSignedMoney, shortDate } from "./format";

/**
 * Searchable / filterable / sortable transaction ledger (theme.md tables:
 * glass card, mono 10px uppercase headers, hairline rows, tabular money).
 * Sort badges: BUSINESS ok-tinted, PERSONAL dim, REVIEW warn-tinted.
 */

type SortBadge = "BUSINESS" | "PERSONAL" | "REVIEW";

const SORT_CHIP: Record<SortBadge, string> = {
  BUSINESS: "bg-ok/10 text-ok ring-ok/25",
  PERSONAL: "bg-white/5 text-dim ring-white/10",
  REVIEW: "bg-warn/10 text-warn ring-warn/25",
};

type Filter = "all" | "business" | "personal" | "review" | "deductible" | "transfers";

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: "all", label: "All" },
  { id: "business", label: "Business" },
  { id: "personal", label: "Personal" },
  { id: "review", label: "Needs review" },
  { id: "deductible", label: "Deductible" },
  { id: "transfers", label: "Transfers" },
];

type SortKey = "date" | "amount";

function badgeFor(t: FinanceTransaction): SortBadge {
  if (t.sort === "business") return "BUSINESS";
  if (t.sort === "personal") return "PERSONAL";
  return "REVIEW";
}

export function FinanceTxnTable({ transactions }: { transactions: FinanceTransaction[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return transactions
      .filter((t) => {
        if (filter === "business") return t.sort === "business";
        if (filter === "personal") return t.sort === "personal";
        if (filter === "review") return t.sort === "unresolved";
        if (filter === "deductible") return t.deductible;
        if (filter === "transfers") return t.is_transfer;
        return true;
      })
      .filter((t) => {
        if (!q) return true;
        return (
          t.description.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const dir = sortDir === "asc" ? 1 : -1;
        if (sortKey === "amount") return (a.amount - b.amount) * dir;
        return a.date.localeCompare(b.date) * dir;
      });
  }, [transactions, query, filter, sortKey, sortDir]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  }

  return (
    <div className="space-y-4">
      {/* Filter + search row */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap items-center gap-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded-lg px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.15em] transition-colors ${
                filter === f.id ? "bg-white/[0.06] text-fg" : "text-faint hover:text-dim"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search descriptions or categories…"
          className="ml-auto w-full max-w-xs rounded-xl border border-line-2 bg-ink/60 px-3 py-1.5 text-sm text-fg placeholder:text-faint focus:border-brand/60 focus:outline-none"
        />
      </div>

      {rows.length === 0 ? (
        <div className="glass rounded-2xl p-8 text-center text-sm text-dim">
          No transactions in this view.
        </div>
      ) : (
        <div className="glass overflow-hidden rounded-2xl">
          {/* header */}
          <div className="grid grid-cols-[4.6rem_1fr_7.5rem] gap-x-3 border-b border-line px-4 py-2.5 font-mono text-[10px] uppercase tracking-[0.2em] text-faint sm:grid-cols-[5.2rem_1fr_8rem]">
            <button
              type="button"
              onClick={() => toggleSort("date")}
              className="text-left font-medium transition-colors hover:text-dim"
            >
              Date {sortKey === "date" ? (sortDir === "asc" ? "↑" : "↓") : ""}
            </button>
            <span className="font-medium">Description</span>
            <button
              type="button"
              onClick={() => toggleSort("amount")}
              className="text-right font-medium transition-colors hover:text-dim"
            >
              Amount {sortKey === "amount" ? (sortDir === "asc" ? "↑" : "↓") : ""}
            </button>
          </div>

          {rows.map((t) => (
            <div
              key={t.id}
              className="grid grid-cols-[4.6rem_1fr_7.5rem] items-baseline gap-x-3 border-b border-white/[0.04] px-4 py-3 font-mono text-xs last:border-b-0 sm:grid-cols-[5.2rem_1fr_8rem]"
            >
              <span className="tabular-nums text-faint">{shortDate(t.date)}</span>
              <div className="min-w-0">
                <p className="truncate font-sans text-sm text-fg">{t.description}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-dim">
                    {t.category}
                  </span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.1em] ring-1 ring-inset ${SORT_CHIP[badgeFor(t)]}`}
                  >
                    {badgeFor(t)}
                  </span>
                  {t.is_transfer && (
                    <span className="rounded-md bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-faint ring-1 ring-inset ring-white/10">
                      Transfer
                    </span>
                  )}
                  {t.deductible && (
                    <span
                      title={
                        t.deduction_note ??
                        t.deduction_category ??
                        "Deductible business expense"
                      }
                      className="cursor-help rounded-md bg-brand/15 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-soft-brand ring-1 ring-inset ring-brand/25"
                    >
                      Deductible
                    </span>
                  )}
                </div>
              </div>
              <span
                className={`text-right font-semibold tabular-nums ${
                  t.amount >= 0 ? "text-ok" : "text-fg"
                }`}
              >
                {fmtSignedMoney(t.amount)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
