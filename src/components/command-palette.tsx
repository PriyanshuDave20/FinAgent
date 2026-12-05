"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

interface PaletteJob {
  job_id: string;
  name: string;
  status: string;
}

/**
 * Command palette (theme.md): centered modal at 14vh over a blurred black
 * scrim, mono search row with a ⌘ glyph, actions + jobs. ⌘K/Ctrl+K opens,
 * Esc closes, arrows move, Enter selects.
 */
export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [jobs, setJobs] = useState<PaletteJob[]>([]);
  const [financeJobs, setFinanceJobs] = useState<PaletteJob[]>([]);
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setCursor(0);
    inputRef.current?.focus();
    fetch("/api/reconciliation/jobs")
      .then((res) => (res.ok ? (res.json() as Promise<PaletteJob[]>) : []))
      .then(setJobs)
      .catch(() => setJobs([]));
    fetch("/api/finance/jobs")
      .then((res) => (res.ok ? (res.json() as Promise<PaletteJob[]>) : []))
      .then((items) => setFinanceJobs(items))
      .catch(() => setFinanceJobs([]));
  }, [open]);

  const items = useMemo(() => {
    const actions = [
      { key: "act-dash", label: "Dashboard", hint: "All reconciliations", href: "/dashboard" },
      {
        key: "act-finance-new",
        label: "New finance import",
        hint: "Statements → insights",
        href: "/finance",
      },
      {
        key: "act-new",
        label: "New reconciliation",
        hint: "Upload a statement",
        href: "/dashboard#new-reconciliation",
      },
      { key: "act-about", label: "About Oracl", hint: "Mission & principles", href: "/about" },
    ];
    const financeItems = financeJobs.map((j) => ({
      key: `fin-job-${j.job_id}`,
      label: j.name,
      hint: `finance job · ${j.status.replace("_", " ")}`,
      href: `/finance/${j.job_id}`,
    }));
    const jobItems = jobs.map((j) => ({
      key: `job-${j.job_id}`,
      label: j.name,
      hint: `job · ${j.status.replace("_", " ")}`,
      href: `/jobs/${j.job_id}`,
    }));
    const all = [...actions, ...financeItems, ...jobItems];
    if (!query) return all;
    const q = query.toLowerCase();
    return all.filter(
      (i) => i.label.toLowerCase().includes(q) || i.hint.toLowerCase().includes(q),
    );
  }, [jobs, financeJobs, query]);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setCursor((c) => Math.min(c + 1, items.length - 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setCursor((c) => Math.max(c - 1, 0));
      } else if (e.key === "Enter" && items[cursor]) {
        e.preventDefault();
        router.push(items[cursor].href);
        onClose();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, items, cursor, router, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="absolute left-1/2 top-[14vh] w-full max-w-xl -translate-x-1/2 rounded-2xl border border-line-2 bg-panel shadow-2xl shadow-black/50"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Command palette"
      >
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <span className="font-mono text-sm text-faint">⌘</span>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search actions and jobs…"
            className="w-full bg-transparent text-sm text-fg placeholder:text-faint focus:outline-none"
          />
          <kbd>esc</kbd>
        </div>
        <ul className="max-h-[50vh] overflow-y-auto p-2">
          {items.map((item, i) => (
            <li key={item.key}>
              <button
                type="button"
                onMouseEnter={() => setCursor(i)}
                onClick={() => {
                  router.push(item.href);
                  onClose();
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                  i === cursor ? "bg-white/[0.06] text-fg" : "text-dim"
                }`}
              >
                <span className="truncate">{item.label}</span>
                <span className="ml-4 shrink-0 font-mono text-[10px] uppercase tracking-[0.15em] text-faint">
                  {item.hint}
                </span>
              </button>
            </li>
          ))}
          {items.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-faint">No results.</li>
          )}
        </ul>
      </div>
    </div>
  );
}
