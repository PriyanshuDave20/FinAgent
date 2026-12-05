/**
 * Gauge ring per theme.md: r=44, stroke 8, track white/7%. Green at/above
 * target (0.90), amber ≥ 70%, red below — with a soft same-color glow and a
 * small white tick at the target. Dashoffset animates over 900ms.
 */
const TARGET = 0.9;
const RADIUS = 44;
const STROKE = 8;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function MatchRateGauge({ rate }: { rate: number }) {
  const pct = Math.min(Math.max(rate, 0), 1);
  const color = pct >= TARGET ? "#34d399" : pct >= 0.7 ? "#fbbf24" : "#f87171";
  // Tick angle: -90° (top) + fraction of the full circle
  const tickAngle = -90 + 360 * TARGET;

  return (
    <svg width="128" height="128" viewBox="0 0 100 100" role="img" aria-label={`Match rate ${(pct * 100).toFixed(1)}%`}>
      <circle cx="50" cy="50" r={RADIUS} fill="none" stroke="rgba(255,255,255,.07)" strokeWidth={STROKE} />
      <circle
        cx="50"
        cy="50"
        r={RADIUS}
        fill="none"
        stroke={color}
        strokeWidth={STROKE}
        strokeLinecap="round"
        strokeDasharray={CIRCUMFERENCE}
        strokeDashoffset={CIRCUMFERENCE * (1 - pct)}
        transform="rotate(-90 50 50)"
        style={{
          transition: "stroke-dashoffset 900ms cubic-bezier(.2,.8,.2,1)",
          filter: `drop-shadow(0 0 6px ${color}66)`,
        }}
      />
      {/* target tick */}
      <line
        x1="50"
        y1="2.5"
        x2="50"
        y2="7.5"
        stroke="#fff"
        strokeWidth="1.5"
        transform={`rotate(${tickAngle} 50 50)`}
      />
      <text
        x="50"
        y="52"
        textAnchor="middle"
        fontSize="20"
        fontWeight="600"
        letterSpacing="-0.03em"
        fill="#eceef2"
      >
        {(pct * 100).toFixed(0)}%
      </text>
      <text
        x="50"
        y="66"
        textAnchor="middle"
        fontSize="7"
        letterSpacing="0.2em"
        fill="#5d6470"
      >
        MATCH RATE
      </text>
    </svg>
  );
}
