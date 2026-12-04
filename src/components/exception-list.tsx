import type { ExceptionItem } from "@/lib/models/reconciliation";

const SEVERITY_STYLES: Record<string, string> = {
  critical: "bg-red-50 text-red-800 border-red-200",
  high: "bg-orange-50 text-orange-800 border-orange-200",
  medium: "bg-amber-50 text-amber-800 border-amber-200",
  low: "bg-gray-50 text-gray-700 border-gray-200",
};

const SEVERITY_ORDER = ["critical", "high", "medium", "low"] as const;

export function ExceptionList({ exceptions }: { exceptions: ExceptionItem[] }) {
  if (exceptions.length === 0) {
    return (
      <p className="text-sm text-[#6e6e73]">No exceptions — everything matched.</p>
    );
  }

  return (
    <div className="space-y-4">
      {SEVERITY_ORDER.map((severity) => {
        const group = exceptions.filter((e) => e.severity === severity);
        if (group.length === 0) return null;
        return (
          <div key={severity} className="space-y-2">
            <h4 className="font-mono text-[11px] font-semibold uppercase tracking-[0.15em] text-[#86868b]">
              {severity} ({group.length})
            </h4>
            <ul className="space-y-2">
              {group.map((exc) => (
                <li
                  key={exc.id}
                  className={`rounded-md border p-3 text-sm ${SEVERITY_STYLES[severity]}`}
                >
                  <p className="font-semibold">{exc.reason}</p>
                  {exc.bank_txn && (
                    <p className="mt-1 text-xs opacity-80">
                      Bank: {exc.bank_txn.description} —{" "}
                      {exc.bank_txn.amount.toFixed(2)} {exc.bank_txn.currency} on{" "}
                      {exc.bank_txn.date}
                    </p>
                  )}
                  {exc.erp_entries.length > 0 && (
                    <p className="mt-1 text-xs opacity-80">
                      ERP: {exc.erp_entries[0].description} —{" "}
                      {exc.erp_entries[0].amount.toFixed(2)} on{" "}
                      {exc.erp_entries[0].date}
                    </p>
                  )}
                  <p className="mt-1 text-xs uppercase tracking-wide opacity-60">
                    status: {exc.status}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
