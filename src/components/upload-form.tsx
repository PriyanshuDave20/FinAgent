"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function UploadForm() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const form = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/reconciliation/jobs", {
        method: "POST",
        body: form,
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { detail?: string };
        const hint =
          res.status === 413
            ? " (PDF too large — Vercel limits uploads to 4.5 MB per request)"
            : "";
        setError((data.detail ?? `Upload failed (${res.status})`) + hint);
        return;
      }
      const data = (await res.json()) as { job_id: string };
      router.push(`/jobs/${data.job_id}`);
    } catch (err) {
      setError(String(err));
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass =
    "w-full rounded-md border border-white/15 bg-[#0d100d] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 [color-scheme:dark] focus:border-emerald-400/60 focus:outline-none";

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-4 rounded-lg border border-white/10 bg-[#0d100d] p-6"
    >
      <h2 className="text-base font-medium text-zinc-50">New reconciliation job</h2>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-zinc-400">Job name</span>
          <input name="job_name" required className={inputClass} placeholder="Jan 2026 Reconciliation" />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-zinc-400">Account ID</span>
          <input name="account_id" required className={inputClass} placeholder="CHECKING-001" />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-zinc-400">Entity (optional)</span>
          <input name="entity" className={inputClass} placeholder="MAIN" />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-zinc-400">ERP source</span>
          <select name="erp_source" defaultValue="netsuite" className={inputClass}>
            <option value="netsuite">netsuite</option>
            <option value="quickbooks">quickbooks</option>
            <option value="xero">xero</option>
            <option value="sage">sage</option>
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-zinc-400">Period start</span>
          <input name="period_start" type="date" required className={inputClass} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-zinc-400">Period end</span>
          <input name="period_end" type="date" required className={inputClass} />
        </label>
      </div>

      <label className="block text-sm">
        <span className="mb-1 block font-medium text-zinc-400">
          Bank statements (PDF, up to 4.5 MB total)
        </span>
        <input
          name="files"
          type="file"
          accept=".pdf"
          multiple
          required
          className="block w-full text-sm text-zinc-400 [color-scheme:dark] file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-emerald-400 file:px-3 file:py-2 file:font-mono file:text-sm file:font-medium file:text-[#0a0c0a] hover:file:bg-emerald-300"
        />
      </label>

      {error && (
        <p className="rounded-md border border-red-400/30 bg-red-400/10 px-3 py-2 text-sm text-red-300">{error}</p>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="rounded-md bg-emerald-400 px-4 py-2 font-mono text-sm font-medium tracking-wider text-[#0a0c0a] transition-colors hover:bg-emerald-300 disabled:opacity-50"
      >
        {submitting ? "Starting…" : "Start reconciliation"}
      </button>
    </form>
  );
}
