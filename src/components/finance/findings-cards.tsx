import type {
  DuplicateFinding,
  SubscriptionFinding,
  UnusualFinding,
} from "@/lib/models/finance";
import { fmtMoney } from "./format";

/**
 * Server-safe presentational cards for the three detect-node finding types
 * (theme.md tables: glass rounded-2xl, mono 10px uppercase headers,
 * tabular money, hairline rows).
 */

function CardShell({
  eyebrow,
  title,
  count,
  children,
  footer,
}: {
  eyebrow: string;
  title: string;
  count?: number;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <section className="glass overflow-hidden rounded-2xl">
      <div className="flex items-center gap-3 border-b border-line px-5 py-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-brand">
            {eyebrow}
          </p>
          <h2 className="mt-0.5 text-base font-semibold text-fg">{title}</h2>
        </div>
        {typeof count === "number" && (
          <span
            className={`ml-auto rounded-full px-2 py-0.5 font-mono text-[10px] tabular-nums ${
              count > 0 ? "bg-warn/10 text-warn" : "bg-white/[0.06] text-dim"
            }`}
          >
            {count}
          </span>
        )}
      </div>
      {children}
      {footer}
    </section>
  );
}

function ConfChip({ value }: { value: number }) {
  return (
    <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-dim">
      {(value * 100).toFixed(0)}% conf
    </span>
  );
}

export function SubscriptionFindingsCard({
  items,
}: {
  items: SubscriptionFinding[];
}) {
  const monthlyTotal = items.reduce((s, f) => s + f.monthly_amount, 0);
  return (
    <CardShell
      eyebrow="Subscriptions"
      title="Recurring charges"
      count={items.length}
      footer={
        items.length > 0 ? (
          <div className="flex items-center justify-between border-t border-line bg-white/[0.02] px-5 py-3 text-sm">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-faint">
              Monthly total
            </span>
            <span className="font-semibold tabular-nums text-warn">
              {fmtMoney(monthlyTotal)}/mo
            </span>
          </div>
        ) : undefined
      }
    >
      {items.length === 0 ? (
        <p className="px-5 py-6 text-sm text-dim">
          No subscriptions detected — nothing recurring in this window.
        </p>
      ) : (
        <ul>
          {items.map((f) => (
            <li
              key={f.id}
              className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 border-b border-white/[0.04] px-5 py-3.5 last:border-b-0 sm:grid-cols-[1fr_6.5rem_5rem_5.5rem_6.5rem]"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-fg">{f.merchant}</p>
                <p className="mt-0.5 font-mono text-[11px] text-faint">
                  {f.first_date} → {f.last_date} <ConfChip value={f.confidence} />
                </p>
              </div>
              <span className="hidden text-right font-mono text-xs tabular-nums text-dim sm:block">
                {fmtMoney(f.monthly_amount)}
              </span>
              <span className="hidden font-mono text-xs tabular-nums text-faint sm:block">
                {f.cadence_days}d
              </span>
              <span className="hidden text-right font-mono text-xs tabular-nums text-faint sm:block">
                ×{f.occurrences}
              </span>
              <span className="text-right font-mono text-xs font-semibold tabular-nums text-fg">
                {fmtMoney(f.total_spent)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </CardShell>
  );
}

export function DuplicateFindingsCard({ items }: { items: DuplicateFinding[] }) {
  return (
    <CardShell eyebrow="Duplicates" title="Possible double charges" count={items.length}>
      {items.length === 0 ? (
        <p className="px-5 py-6 text-sm text-dim">
          No duplicate charges found — nothing to dispute.
        </p>
      ) : (
        <ul>
          {items.map((f) => (
            <li
              key={f.id}
              className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 border-b border-white/[0.04] px-5 py-3.5 last:border-b-0 sm:grid-cols-[1fr_6.5rem_6rem_5.5rem]"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-fg">{f.merchant}</p>
                {f.reason && (
                  <p className="mt-0.5 truncate font-mono text-[11px] text-faint">
                    {f.reason}
                  </p>
                )}
              </div>
              <span className="text-right font-mono text-xs font-semibold tabular-nums text-bad">
                {fmtMoney(f.amount)}
              </span>
              <span className="hidden text-right font-mono text-xs tabular-nums text-dim sm:block">
                {f.days_apart}d apart
              </span>
              <span className="hidden text-right sm:block">
                <ConfChip value={f.confidence} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </CardShell>
  );
}

export function UnusualFindingsCard({ items }: { items: UnusualFinding[] }) {
  return (
    <CardShell eyebrow="Unusual" title="Outside your normal pattern" count={items.length}>
      {items.length === 0 ? (
        <p className="px-5 py-6 text-sm text-dim">
          Nothing unusual — spending matches your normal patterns.
        </p>
      ) : (
        <ul>
          {items.map((f) => (
            <li
              key={f.id}
              className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 border-b border-white/[0.04] px-5 py-3.5 last:border-b-0 sm:grid-cols-[1fr_7.5rem_4.5rem]"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-fg">{f.merchant}</p>
                {f.reason && (
                  <p className="mt-0.5 truncate font-mono text-[11px] text-faint">
                    {f.reason}
                  </p>
                )}
              </div>
              <span className="text-right font-mono text-xs tabular-nums text-dim">
                <span className="font-semibold text-fg">{fmtMoney(f.amount)}</span>{" "}
                vs {fmtMoney(f.typical_amount)} typ
              </span>
              <span className="text-right">
                <span className="inline-block rounded-md bg-warn/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-warn ring-1 ring-inset ring-warn/25">
                  {f.ratio.toFixed(1)}×
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </CardShell>
  );
}
