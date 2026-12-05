import type { ForecastMonth, MonthlyFlow } from "@/lib/models/finance";

/**
 * Deterministic monthly cash-flow bar chart (no chart libs). Pure SVG for the
 * bars/gridlines inside a preserveAspectRatio="none" plot, real HTML text for
 * axis + month labels so nothing distorts. Inflow bars are ok-tinted,
 * outflow bars bad-tinted; forecast months render as outlined/dashed bars
 * after a dashed divider.
 */

const OK = "#34d399";
const BAD = "#f87171";

function fmtAxis(n: number): string {
  if (n >= 1000) return `$${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K`;
  return `$${Math.round(n)}`;
}

/** Round the y-max up to a friendly 1/2/2.5/5 × 10^k step. */
function niceMax(v: number): number {
  if (v <= 0) return 100;
  const mag = 10 ** Math.floor(Math.log10(v));
  const n = v / mag;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return step * mag;
}

export function CashFlowChart({
  months,
  forecast = [],
  large = false,
}: {
  months: MonthlyFlow[];
  forecast?: ForecastMonth[];
  large?: boolean;
}) {
  if (months.length === 0 && forecast.length === 0) {
    return <p className="text-sm text-dim">No cash-flow data yet.</p>;
  }

  const values = [
    ...months.flatMap((m) => [m.inflow, m.outflow]),
    ...forecast.flatMap((f) => [f.projected_inflow, f.projected_outflow]),
  ];
  const yMax = niceMax(Math.max(0, ...values));
  const n = months.length + forecast.length;
  const slotW = 100 / n; // viewBox x-space is 0..100
  const barW = slotW * 0.26;
  const barGap = slotW * 0.08;
  const groupW = barW * 2 + barGap;
  const plotH = large ? 220 : 168;

  const yFor = (v: number) => 100 - (Math.max(v, 0) / yMax) * 100;

  const bar = (
    x: number,
    v: number,
    color: string,
    projected: boolean,
    key: string,
  ) => {
    const h = (Math.max(v, 0) / yMax) * 100;
    if (projected) {
      return (
        <rect
          key={key}
          x={x}
          y={100 - h}
          width={barW}
          height={Math.max(h, 0.5)}
          rx={1.5}
          fill={color}
          fillOpacity={0.07}
          stroke={color}
          strokeOpacity={0.75}
          strokeDasharray="4 3"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      );
    }
    return (
      <rect
        key={key}
        x={x}
        y={100 - h}
        width={barW}
        height={h}
        rx={1.5}
        fill={color}
        fillOpacity={color === OK ? 0.72 : 0.5}
      />
    );
  };

  let i = 0;
  const historyBars = months.map((m) => {
    const x0 = i++ * slotW + (slotW - groupW) / 2;
    return (
      <g key={m.month}>
        {bar(x0, m.inflow, OK, false, `${m.month}-in`)}
        {bar(x0 + barW + barGap, m.outflow, BAD, false, `${m.month}-out`)}
      </g>
    );
  });
  const forecastBars = forecast.map((f) => {
    const x0 = i++ * slotW + (slotW - groupW) / 2;
    return (
      <g key={f.month}>
        {bar(x0, f.projected_inflow, OK, true, `${f.month}-fin`)}
        {bar(x0 + barW + barGap, f.projected_outflow, BAD, true, `${f.month}-fout`)}
      </g>
    );
  });

  const dividerX = months.length * slotW;
  const showDivider = months.length > 0 && forecast.length > 0;

  return (
    <div className="pl-11">
      <div className="relative" style={{ height: plotH }}>
        {/* y-axis labels (HTML so they never distort) */}
        <div className="absolute -top-2 left-0 w-9 text-right font-mono text-[9px] tabular-nums text-faint">
          {fmtAxis(yMax)}
        </div>
        <div className="absolute left-0 top-1/2 w-9 -translate-y-1/2 text-right font-mono text-[9px] tabular-nums text-faint">
          {fmtAxis(yMax / 2)}
        </div>
        <div className="absolute bottom-0 left-0 w-9 text-right font-mono text-[9px] tabular-nums text-faint">
          $0
        </div>

        <svg
          className="absolute inset-0 h-full w-full"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          role="img"
          aria-label={`Monthly cash flow, y-axis up to ${fmtAxis(yMax)}`}
        >
          {/* gridlines */}
          <line
            x1={0} x2={100} y1={50} y2={50}
            stroke="rgba(255,255,255,0.06)" strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1={0} x2={100} y1={100} y2={100}
            stroke="rgba(255,255,255,0.12)" strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
          {historyBars}
          {forecastBars}
          {showDivider && (
            <line
              x1={dividerX} x2={dividerX} y1={4} y2={100}
              stroke="rgba(255,255,255,0.14)" strokeWidth={1}
              strokeDasharray="3 4" vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
      </div>

      {/* month labels */}
      <div className="mt-2 flex border-t border-white/[0.04] pt-1.5">
        {months.map((m) => (
          <span
            key={m.month}
            style={{ width: `${slotW}%` }}
            className="truncate text-center font-mono text-[9px] uppercase tracking-[0.12em] text-faint"
          >
            {m.month}
          </span>
        ))}
        {forecast.map((f) => (
          <span
            key={f.month}
            style={{ width: `${slotW}%` }}
            className="truncate text-center font-mono text-[9px] uppercase tracking-[0.12em] text-soft-brand/70"
          >
            {f.month}
          </span>
        ))}
      </div>

      {/* legend */}
      <div className="mt-3 flex flex-wrap items-center gap-4 font-mono text-[10px] uppercase tracking-[0.15em] text-faint">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm" style={{ background: "rgba(52,211,153,0.72)" }} />
          Inflow
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm" style={{ background: "rgba(248,113,113,0.5)" }} />
          Outflow
        </span>
        {forecast.length > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-sm"
              style={{
                border: `1px dashed ${OK}`,
                background: "rgba(52,211,153,0.07)",
              }}
            />
            Projected
          </span>
        )}
      </div>
    </div>
  );
}
