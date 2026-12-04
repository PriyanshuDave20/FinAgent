/** SVG donut gauge for the match rate. */
export function MatchRateGauge({ rate }: { rate: number }) {
  const pct = Math.min(Math.max(rate, 0), 1);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const color = pct >= 0.9 ? "#16a34a" : pct >= 0.7 ? "#f59e0b" : "#ef4444";

  return (
    <div className="flex items-center gap-3">
      <svg width="96" height="96" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="#e0e0e0" strokeWidth="10" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - pct)}
          transform="rotate(-90 50 50)"
        />
        <text
          x="50"
          y="54"
          textAnchor="middle"
          fontSize="16"
          fontWeight="600"
          fill="#1d1d1f"
        >
          {(pct * 100).toFixed(0)}%
        </text>
      </svg>
      <div>
        <p className="text-sm font-semibold text-[#1d1d1f]">Match rate</p>
        <p className="font-mono text-xs text-[#86868b]">
          {pct >= 0.9
            ? "Target met"
            : pct >= 0.7
              ? "Below 90% target"
              : "Needs attention"}
        </p>
      </div>
    </div>
  );
}
