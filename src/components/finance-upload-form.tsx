"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { STATEMENT_KINDS } from "@/lib/models/finance";

/**
 * Finance import form — mirrors upload-form.tsx styling exactly (same
 * inputClass/labelClass patterns, dashed file zone, white submit pill with
 * soft shadow, error banner). POSTs multipart FormData to
 * /api/finance/jobs and redirects to the new job's workspace.
 */
export function FinanceUploadForm() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const form = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/finance/jobs", {
        method: "POST",
        body: form,
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { detail?: string };
        const hint =
          res.status === 413
            ? " (PDFs too large — Vercel limits uploads to 4.5 MB per request)"
            : "";
        setError((data.detail ?? `Import failed (${res.status})`) + hint);
        return;
      }
      const data = (await res.json()) as { job_id: string };
      router.push(`/finance/${data.job_id}`);
    } catch (err) {
      setError(String(err));
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass =
    "w-full rounded-xl border border-line-2 bg-ink/60 px-3 py-2 text-sm text-fg placeholder:text-faint focus:border-brand/60 focus:outline-none";
  const labelClass =
    "mb-1.5 block font-mono text-[10px] uppercase tracking-[0.2em] text-faint";

  return (
    <form
      id="new-finance-import"
      onSubmit={onSubmit}
      className="glass scroll-mt-24 space-y-5 rounded-2xl p-6"
    >
      <div>
        <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-brand">
          New import
        </p>
        <h2 className="mt-1.5 text-lg font-semibold text-fg">
          Import statements
        </h2>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="block text-sm">
          <span className={labelClass}>Job name</span>
          <input
            name="job_name"
            required
            className={inputClass}
            placeholder="2025 Business imports"
          />
        </label>
        <label className="block text-sm">
          <span className={labelClass}>Statement kind</span>
          <select name="statement_kind" defaultValue="bank" className={inputClass}>
            {STATEMENT_KINDS.map((k) => (
              <option key={k} value={k}>
                {k === "bank" ? "bank" : "credit_card"}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className={labelClass}>Entity (optional)</span>
          <input name="entity" className={inputClass} placeholder="SOLE PROP" />
        </label>
        <label className="block text-sm">
          <span className={labelClass}>Tax year</span>
          <input
            name="tax_year"
            type="number"
            required
            min={2000}
            max={2100}
            defaultValue={new Date().getFullYear()}
            className={inputClass}
          />
        </label>
      </div>

      <label className="block text-sm">
        <span className={labelClass}>
          Statements (PDF, CSV, OFX/QFX or QIF — multiple, up to 4.5 MB total)
        </span>
        <input
          name="files"
          type="file"
          accept=".pdf,.csv,.ofx,.qfx,.qif"
          multiple
          required
          className="block w-full cursor-pointer rounded-xl border border-dashed border-line-2 bg-ink/60 px-3 py-3 text-sm text-dim transition-colors file:mr-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-white file:px-4 file:py-1.5 file:font-mono file:text-xs file:font-semibold file:text-ink hover:border-brand/40 hover:file:bg-btn-hover"
        />
      </label>

      {error && (
        <p className="rounded-xl border border-bad/30 bg-bad/[0.07] px-3 py-2 text-sm text-bad">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-ink shadow-[0_0_0_1px_rgba(255,255,255,.1),0_6px_24px_-10px_rgba(61,139,255,.45)] transition-colors hover:bg-btn-hover disabled:opacity-50"
      >
        {submitting && (
          <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
        )}
        {submitting ? "Parsing statements…" : "▶ Start import"}
      </button>
    </form>
  );
}
