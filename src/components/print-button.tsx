"use client";

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-full bg-[#1d1d1f] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-black"
    >
      Print / Save PDF
    </button>
  );
}
