import Link from "next/link";

export function SiteNav() {
  return (
    <header className="sticky top-0 z-10 border-b border-white/10 bg-[#0a0c0a]/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <a href="/" className="font-mono text-sm tracking-[0.2em] text-zinc-50">
          ORACL<span className="text-emerald-400">_</span>
        </a>
        <nav className="hidden items-center gap-8 font-mono text-xs tracking-widest text-zinc-400 sm:flex">
          <a href="/#workflow" className="transition-colors hover:text-zinc-50">
            WORKFLOW
          </a>
          <a href="/#scoring" className="transition-colors hover:text-zinc-50">
            SCORING
          </a>
          <Link href="/about" className="transition-colors hover:text-zinc-50">
            ABOUT
          </Link>
        </nav>
        <Link
          href="/dashboard"
          className="rounded-md bg-emerald-400 px-4 py-2 font-mono text-xs font-medium tracking-wider text-[#0a0c0a] transition-colors hover:bg-emerald-300"
        >
          OPEN DASHBOARD
        </Link>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-white/10">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 py-10 font-mono text-[11px] tracking-widest text-zinc-600 sm:flex-row">
        <span>ORACL — DETERMINISTIC RECONCILIATION</span>
        <span>NEXT.JS · LANGGRAPH.JS · ZOD</span>
        <span>© {new Date().getFullYear()} ORACL</span>
      </div>
    </footer>
  );
}
