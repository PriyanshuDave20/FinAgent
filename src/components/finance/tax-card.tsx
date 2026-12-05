import type { TaxPlan } from "@/lib/models/finance";
import { fmtMoney, shortDate } from "./format";

/**
 * Tax plan card (server-safe): suggested set-aside as the hero number with a
 * .text-gradient treatment, rate + band line, a business income mini-dl and
 * the quarterly payment schedule with days-away chips.
 */

const pct = (n: number): string => `${(n * 100).toFixed(0)}%`;

export function TaxCard({ plan, taxYear }: { plan: TaxPlan | null; taxYear: number }) {
  if (!plan) {
    return (
      <section className="glass rounded-2xl p-6">
        <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-brand">
          Tax plan
        </p>
        <h2 className="mt-1 text-base font-semibold text-fg">
          FY {taxYear}
        </h2>
        <p className="mt-3 text-sm text-dim">
          No tax plan yet — set-asides appear here once the run finishes
          crunching your business income.
        </p>
      </section>
    );
  }

  return (
    <section className="glass rounded-2xl p-6">
      <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-brand">
        Tax plan · FY {plan.tax_year}
      </p>

      <p className="mt-4 text-4xl font-semibold tracking-tight text-gradient tabular-nums sm:text-5xl">
        {fmtMoney(plan.set_aside_amount)}
      </p>
      <p className="mt-2 text-sm text-dim">
        {pct(plan.suggested_rate)} of net business income · band{" "}
        {pct(plan.rate_band_low)}–{pct(plan.rate_band_high)}%
      </p>

      <dl className="mt-6 grid grid-cols-3 gap-x-6 gap-y-3 border-t border-line pt-5 text-sm">
        <div>
          <dt className="font-mono text-[10px] uppercase tracking-[0.15em] text-faint">
            Business income
          </dt>
          <dd className="mt-0.5 font-medium tabular-nums text-fg">
            {fmtMoney(plan.business_income)}
          </dd>
        </div>
        <div>
          <dt className="font-mono text-[10px] uppercase tracking-[0.15em] text-faint">
            Deductible
          </dt>
          <dd className="mt-0.5 font-medium tabular-nums text-ok">
            {fmtMoney(plan.deductible_total)}
          </dd>
        </div>
        <div>
          <dt className="font-mono text-[10px] uppercase tracking-[0.15em] text-faint">
            Net business
          </dt>
          <dd className="mt-0.5 font-medium tabular-nums text-fg">
            {fmtMoney(plan.estimated_net_business_income)}
          </dd>
        </div>
      </dl>

      {plan.quarterly.length > 0 && (
        <div className="mt-6 border-t border-line pt-5">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-faint">
            Quarterly payments
          </p>
          <ul className="mt-3 space-y-2">
            {plan.quarterly.map((q) => {
              const chip =
                q.status === "past"
                  ? "bg-white/[0.04] text-faint line-through ring-white/10"
                  : q.days_away < 30
                    ? "bg-warn/10 text-warn ring-warn/25"
                    : "bg-white/[0.06] text-dim ring-white/10";
              const label =
                q.status === "past" ? "past" : `${q.days_away}d away`;
              return (
                <li
                  key={q.label}
                  className={`flex items-center justify-between rounded-xl border border-line bg-white/[0.03] px-3.5 py-2.5 text-sm ${
                    q.status === "past" ? "opacity-60" : ""
                  }`}
                >
                  <span className="flex items-baseline gap-3">
                    <span className="font-medium text-fg">{q.label}</span>
                    <span className="font-mono text-[11px] tabular-nums text-faint">
                      due {shortDate(q.due_date)}
                    </span>
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ring-1 ring-inset ${chip}`}
                  >
                    {label}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <p className="mt-6 text-xs leading-relaxed text-faint">
        {plan.note ? `${plan.note} ` : ""}
        Estimates only — not tax advice. Confirm with your accountant before
        filing.
      </p>
    </section>
  );
}
