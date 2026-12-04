import Link from "next/link";

export function SiteNav() {
  return (
    <header className="sticky top-0 z-10 border-b border-[#f0f0f0] bg-white/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <a href="/" className="font-mono text-sm font-semibold tracking-[0.2em] text-[#1d1d1f]">
          ORACL<span className="text-[#0066cc]">_</span>
        </a>
        <nav className="hidden items-center gap-8 font-mono text-xs tracking-widest text-[#6e6e73] sm:flex">
          <a href="/#workflow" className="transition-colors hover:text-[#1d1d1f]">
            WORKFLOW
          </a>
          <a href="/#scoring" className="transition-colors hover:text-[#1d1d1f]">
            SCORING
          </a>
          <Link href="/about" className="transition-colors hover:text-[#1d1d1f]">
            ABOUT
          </Link>
        </nav>
        <Link
          href="/dashboard"
          className="rounded-full bg-[#0066cc] px-5 py-2 font-mono text-xs font-semibold tracking-wider text-white transition-colors hover:bg-[#0077ed]"
        >
          OPEN DASHBOARD
        </Link>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-[#f0f0f0] bg-white">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 py-10 font-mono text-[11px] tracking-widest text-[#86868b] sm:flex-row">
        <span>ORACL — DETERMINISTIC RECONCILIATION</span>
        <span>NEXT.JS · LANGGRAPH.JS · ZOD</span>
        <span>© {new Date().getFullYear()} ORACL</span>
      </div>
    </footer>
  );
}
