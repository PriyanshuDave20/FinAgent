"use client";

import { useEffect, useRef, useState } from "react";
import type { CopilotAnswer } from "@/lib/models/finance";
import type { CopilotTurn } from "@/lib/finance/copilot";

/**
 * "✦ Ask Oracl Copilot" chat card (theme.md copilot drawer styling adapted
 * to an inline card): user bubbles right-aligned brand-tinted, copilot
 * replies in glass bubbles with a source chip + cited transaction ids,
 * a shimmer bar while waiting. Each POST carries the prior Q/A pairs (up to
 * 6) as `history` so the Claude fallback stays multi-turn.
 */

/** Max prior Q/A pairs sent with each request (route caps again). */
const MAX_HISTORY = 6;

interface Msg {
  role: "user" | "copilot";
  text: string;
  source?: CopilotAnswer["source"];
  cited?: string[];
}

const SUGGESTIONS = [
  "How much did I spend on software?",
  "What are my subscriptions?",
  "Any duplicate charges?",
  "How much should I set aside for taxes?",
  "What's my cash flow forecast?",
  "What can I deduct?",
];

function SourceChip({ source }: { source: CopilotAnswer["source"] }) {
  const style =
    source === "deterministic"
      ? "bg-brand/15 text-soft-brand ring-brand/25"
      : "text-[#c4b5fd] ring-[rgba(124,58,237,0.35)]";
  return (
    <span
      style={source === "claude" ? { background: "rgba(124,58,237,0.15)" } : undefined}
      className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.15em] ring-1 ring-inset ${style}`}
    >
      {source}
    </span>
  );
}

export function CopilotPanel({ jobId }: { jobId: string }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, pending]);

  /** Prior complete Q/A pairs from the visible thread (skips a dangling
   *  user bubble left behind by a failed request). */
  function historyFrom(messages: Msg[]): CopilotTurn[] {
    const turns: CopilotTurn[] = [];
    for (let i = 0; i < messages.length && turns.length < MAX_HISTORY; i++) {
      const m = messages[i];
      if (m.role !== "user") continue;
      const reply = messages[i + 1];
      if (reply && reply.role === "copilot") {
        turns.push({ question: m.text, answer: reply.text });
      }
    }
    return turns;
  }

  async function ask(question: string) {
    const q = question.trim();
    if (!q || pending) return;
    setError(null);
    setInput("");
    const history = historyFrom(messages);
    setMessages((m) => [...m, { role: "user", text: q }]);
    setPending(true);
    try {
      const res = await fetch(`/api/finance/jobs/${jobId}/copilot`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, history }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { detail?: string };
        setError(data.detail ?? `Copilot request failed (${res.status})`);
        return;
      }
      const answer = (await res.json()) as CopilotAnswer;
      setMessages((m) => [
        ...m,
        {
          role: "copilot",
          text: answer.answer,
          source: answer.source,
          cited: answer.cited_txn_ids,
        },
      ]);
    } catch (err) {
      setError(String(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="glass rounded-2xl p-5 sm:p-6">
      {/* header */}
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-brand to-brand-2 text-sm text-white"
        >
          ✦
        </span>
        <div>
          <h2 className="text-sm font-semibold text-fg">Ask Oracl Copilot</h2>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-faint">
            deterministic answers · cited to your transactions
          </p>
        </div>
      </div>

      {/* messages / empty state */}
      {messages.length === 0 && !pending ? (
        <div className="mt-5">
          <p className="text-sm text-dim">
            Ask about your imports — spend, subscriptions, deductions, cash
            flow. Every answer cites the transactions it drew from.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => ask(s)}
                className="rounded-full border border-line-2 bg-white/[0.03] px-3 py-1.5 text-xs text-dim transition-colors hover:border-brand/40 hover:text-fg"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div
          ref={listRef}
          className="mt-5 max-h-[26rem] space-y-3 overflow-y-auto pr-1"
        >
          {messages.map((m, i) =>
            m.role === "user" ? (
              <div
                key={i}
                className="row-in ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-brand/20 px-3.5 py-2.5 text-sm text-fg"
              >
                {m.text}
              </div>
            ) : (
              <div key={i} className="row-in max-w-[92%]">
                <div className="glass whitespace-pre-line rounded-2xl rounded-bl-md px-3.5 py-2.5 text-sm leading-relaxed text-dim">
                  {m.text}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {m.source && <SourceChip source={m.source} />}
                  {(m.cited ?? []).slice(0, 6).map((id) => (
                    <span
                      key={id}
                      className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-faint"
                    >
                      #{id.slice(0, 8)}
                    </span>
                  ))}
                </div>
              </div>
            ),
          )}
          {pending && (
            <div className="max-w-[92%]">
              <div className="glass rounded-2xl rounded-bl-md px-3.5 py-3">
                <div className="shimmer h-3 w-44 rounded-full" />
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <p className="mt-3 rounded-xl border border-bad/30 bg-bad/[0.07] px-3 py-2 text-sm text-bad">
          {error}
        </p>
      )}

      {/* composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(input);
        }}
        className="mt-5 flex items-center gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about your money…"
          disabled={pending}
          className="min-w-0 flex-1 rounded-xl border border-line-2 bg-ink/60 px-3 py-2 text-sm text-fg placeholder:text-faint focus:border-brand/60 focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={pending || input.trim().length === 0}
          className="shrink-0 rounded-full bg-gradient-to-r from-brand to-[#4fb6ff] px-4 py-2 text-xs font-semibold text-white shadow-[0_8px_30px_-10px_rgba(61,139,255,.9)] transition-[filter] hover:brightness-110 disabled:opacity-50"
        >
          Send ↵
        </button>
      </form>
    </section>
  );
}
