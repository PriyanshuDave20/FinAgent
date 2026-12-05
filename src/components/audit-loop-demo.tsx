"use client";

import { useEffect, useState } from "react";

/**
 * Self-looping scripted demo of one reconciliation run — plays the same
 * node-by-node output the real workflow emits (extract → match → validate →
 * revise → report), then resets and repeats. Pure client-side theatre; the
 * real numbers mirror an actual Oracl run.
 */

type Tone = "dim" | "fg" | "ok" | "warn" | "bad" | "brand";

const TONE_CLASS: Record<Tone, string> = {
  dim: "text-dim",
  fg: "text-fg",
  ok: "text-ok",
  warn: "text-warn",
  bad: "text-bad",
  brand: "text-soft-brand",
};

type Line = {
  node: string;
  nodeTone?: "warn";
  text: string;
  tone: Tone;
  detail?: string;
  detailTone?: Tone;
};

const SCRIPT: Line[] = [
  { node: "initialize", text: "workflow started · target match rate 90%", tone: "dim" },
  { node: "extract_bank", text: "12 transactions parsed from statement.pdf", tone: "dim" },
  { node: "extract_erp", text: "12 ERP entries loaded (netsuite)", tone: "dim" },
  {
    node: "match",
    text: "PAYROLL RUN 001 → #4471",
    tone: "ok",
    detail: "score 0.95 · HIGH",
    detailTone: "ok",
  },
  {
    node: "match",
    text: "OFFICE RENT JAN → #4478",
    tone: "ok",
    detail: "score 1.00 · HIGH",
    detailTone: "ok",
  },
  {
    node: "match",
    text: "WIRE VENDOR PMT → no ERP candidate",
    tone: "bad",
    detail: "unmatched",
    detailTone: "bad",
  },
  {
    node: "match",
    text: "UTILITIES CITY → #4493",
    tone: "warn",
    detail: "score 0.80 · LOW",
    detailTone: "warn",
  },
  {
    node: "validate",
    text: "match rate 66.7% · target 90% → revise",
    tone: "warn",
  },
  {
    node: "revise",
    text: "learned rule: weekend_offset_match (0.80)",
    nodeTone: "warn",
    tone: "warn",
  },
  {
    node: "match",
    text: "re-match with 4 rules",
    tone: "dim",
    detail: "match rate 91.7%",
    detailTone: "ok",
  },
  {
    node: "detect_exceptions",
    text: "1 exception · severity HIGH",
    tone: "warn",
  },
  {
    node: "generate_report",
    text: "report generated · audit trail sealed (12 steps)",
    tone: "dim",
  },
  {
    node: "recommend",
    text: "handoff: review WIRE VENDOR PMT ($6,200.00)",
    tone: "brand",
  },
  { node: "update_memory", text: "patterns persisted for next run", tone: "dim" },
];

const REVEAL_MS = 620;
const HOLD_MS = 3200;

export function AuditLoopDemo() {
  const [visible, setVisible] = useState(1);
  const [phase, setPhase] = useState<"running" | "done">("running");

  useEffect(() => {
    if (visible < SCRIPT.length) {
      const t = setTimeout(() => setVisible((v) => v + 1), REVEAL_MS);
      return () => clearTimeout(t);
    }
    setPhase("done");
    const t = setTimeout(() => {
      setVisible(1);
      setPhase("running");
    }, HOLD_MS);
    return () => clearTimeout(t);
  }, [visible]);

  const running = phase === "running";
  const progress = Math.round((visible / SCRIPT.length) * 100);

  return (
    <div className="glass glow-border overflow-hidden rounded-2xl">
      {/* window chrome */}
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              running ? "pulse-dot bg-brand" : "bg-ok"
            }`}
          />
          <span className="font-mono text-[11px] text-dim">
            sample audit — june close
          </span>
        </div>
        <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-faint">
          {running ? `reconciling · ${progress}%` : "run complete · looping"}
        </span>
      </div>

      {/* node-by-node log */}
      <div className="min-h-[26rem] px-4 py-3 font-mono text-[11px] leading-6 sm:text-xs">
        {SCRIPT.slice(0, visible).map((line, i) => (
          <div
            key={`${line.node}-${i}`}
            className="row-in flex items-baseline gap-3 border-b border-white/[0.03] py-1.5 last:border-b-0"
          >
            <span
              className={`w-36 shrink-0 truncate ${
                line.nodeTone === "warn" ? "text-warn" : "text-faint"
              }`}
            >
              {line.node}
            </span>
            <span className={`min-w-0 flex-1 truncate ${TONE_CLASS[line.tone]}`}>
              {line.text}
            </span>
            {line.detail && (
              <span className={`shrink-0 tabular-nums ${TONE_CLASS[line.detailTone ?? "dim"]}`}>
                {line.detail}
              </span>
            )}
          </div>
        ))}
        {running && (
          <div className="flex items-baseline gap-3 py-1.5">
            <span className="w-36 shrink-0 text-faint">…</span>
            <span className="shimmer h-3.5 w-40 rounded" />
          </div>
        )}
      </div>

      {/* footer */}
      <div className="flex items-center justify-between border-t border-line px-4 py-3 font-mono text-[11px]">
        <span className="text-faint">
          match_rate <span className="font-semibold text-fg">91.7%</span>
          {" · "}revisions <span className="font-semibold text-fg">1/3</span>
          {" · "}exceptions <span className="font-semibold text-warn">1</span>
        </span>
        <span className={running ? "font-semibold text-soft-brand" : "font-semibold text-ok"}>
          {running ? (
            <>
              RECONCILING<span className="caret">▍</span>
            </>
          ) : (
            <>
              RECONCILED<span className="caret">▍</span>
            </>
          )}
        </span>
      </div>
    </div>
  );
}
