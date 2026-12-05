"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Logo } from "@/components/site-chrome";
import { CommandPalette } from "@/components/command-palette";

/**
 * App shell for /dashboard and /jobs/*: fixed left sidebar on lg+, sticky top
 * bar on mobile, content offset by lg:pl-60. ⌘K opens the command palette.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen(true);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="min-h-screen font-display text-fg">
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-line bg-panel/80 backdrop-blur lg:flex">
        <div className="p-4">
          <Logo />
        </div>

        <div className="px-3">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="flex w-full items-center justify-between rounded-xl border border-line-2 bg-ink/60 px-3 py-2 text-sm text-faint transition-colors hover:border-brand/40 hover:text-dim"
          >
            <span>Search…</span>
            <kbd>⌘K</kbd>
          </button>
        </div>

        <nav className="mt-4 flex-1 space-y-1 px-3">
          <SidebarLink href="/dashboard" glyph="▤" label="Dashboard" active />
          <SidebarLink href="/finance" glyph="✦" label="Finance" />
          <SidebarLink href="/about" glyph="◎" label="About" />
        </nav>

        <div className="p-3">
          <div className="rounded-2xl border border-line bg-gradient-to-b from-brand/10 to-transparent p-4">
            <p className="text-sm font-semibold text-fg">Run a live demo</p>
            <p className="mt-1 text-xs leading-relaxed text-dim">
              Try the flow end to end with a generated statement.
            </p>
            <Link
              href="/dashboard#new-reconciliation"
              className="mt-3 inline-block rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-ink shadow-[0_0_0_1px_rgba(255,255,255,.1),0_6px_24px_-10px_rgba(61,139,255,.45)] transition-colors hover:bg-btn-hover"
            >
              ▶ Live demo
            </Link>
          </div>
          <p className="mt-3 px-1 font-mono text-[10px] uppercase tracking-[0.2em] text-faint">
            Oracl · v1.0
          </p>
        </div>
      </aside>

      {/* Mobile top bar */}
      <div className="sticky top-0 z-40 flex items-center justify-between border-b border-line bg-ink/70 px-4 py-3 backdrop-blur-xl lg:hidden">
        <Logo />
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="rounded-full border border-line-2 bg-white/[0.03] px-3 py-1.5 font-mono text-xs text-fg"
        >
          ⌘K
        </button>
      </div>

      <main className="lg:pl-60">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-8 sm:py-10">{children}</div>
      </main>
    </div>
  );
}

function SidebarLink({
  href,
  glyph,
  label,
  active,
}: {
  href: string;
  glyph: string;
  label: string;
  active?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
        active ? "bg-white/[0.06] text-fg" : "text-dim hover:bg-white/[0.04] hover:text-fg"
      }`}
    >
      <span className={active ? "text-soft-brand" : "text-faint"}>{glyph}</span>
      {label}
    </Link>
  );
}
