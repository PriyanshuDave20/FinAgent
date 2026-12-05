import Link from "next/link";

/** 22px gradient ring + white checkmark, wordmark "Oracl" + brand underscore. */
export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2">
      <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden>
        <defs>
          <linearGradient id="oracl-logo-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#3d8bff" />
            <stop offset="100%" stopColor="#6ee7ff" />
          </linearGradient>
        </defs>
        <circle cx="11" cy="11" r="9" fill="none" stroke="url(#oracl-logo-grad)" strokeWidth="2" />
        <path
          d="M7 11.2l2.6 2.6L15 8.4"
          fill="none"
          stroke="#fff"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="text-[15px] font-semibold text-fg">
        Oracl<span className="text-brand">_</span>
      </span>
    </Link>
  );
}

const NAV_LINKS = [
  { href: "/#product", label: "Product" },
  { href: "/#how", label: "How it works" },
  { href: "/#explainability", label: "Explainability" },
  { href: "/finance", label: "Finance" },
  { href: "/about", label: "About" },
];

export function SiteNav() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-ink/70 backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <Logo />
        <nav className="hidden items-center gap-8 text-sm text-dim md:flex">
          {NAV_LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="transition-colors hover:text-fg">
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard"
            className="hidden rounded-full border border-line-2 bg-white/[0.03] px-4 py-2 text-sm text-fg transition-colors hover:bg-white/[0.07] sm:block"
          >
            Open app
          </Link>
          <Link
            href="/dashboard"
            className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-ink shadow-[0_0_0_1px_rgba(255,255,255,.1),0_6px_24px_-10px_rgba(61,139,255,.45)] transition-colors hover:bg-btn-hover"
          >
            Start reconciling
          </Link>
        </div>
      </div>
    </header>
  );
}

const FOOTER_COLS = [
  {
    header: "PRODUCT",
    links: [
      { href: "/#product", label: "Features" },
      { href: "/#how", label: "How it works" },
      { href: "/#explainability", label: "Explainability" },
      { href: "/dashboard", label: "Open app" },
    ],
  },
  {
    header: "COMPANY",
    links: [
      { href: "/about", label: "About" },
      { href: "/#founders", label: "The team" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 sm:grid-cols-3">
        <div>
          <Logo />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-dim">
            Close the books in minutes, not days. Deterministic reconciliation
            with every score on the record.
          </p>
        </div>
        {FOOTER_COLS.map((col) => (
          <div key={col.header}>
            <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-faint">
              {col.header}
            </p>
            <ul className="mt-4 space-y-2.5 text-sm text-dim">
              {col.links.map((l) => (
                <li key={l.label}>
                  <Link href={l.href} className="transition-colors hover:text-fg">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-6 py-5 font-mono text-[11px] text-faint sm:flex-row sm:items-center sm:justify-between">
          <span>© {new Date().getFullYear()} ORACL</span>
          <span>DETERMINISTIC RECONCILIATION · NEXT.JS + LANGGRAPH.JS</span>
        </div>
      </div>
    </footer>
  );
}
