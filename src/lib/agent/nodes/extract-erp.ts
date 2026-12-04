/**
 * EXTRACT_ERP node. Port of backend/app/agent/nodes/extract_erp.py — the mock
 * ERP generator is the behavioral contract for tests, so its deterministic
 * noise model is preserved exactly:
 *   - entry exists iff i % 10 < 7 (~70%)
 *   - date +1 day iff i % 3 === 0
 *   - amount sign-flipped iff i % 5 === 0 (intentional unmatchable noise)
 *   - description + " - ERP" iff i % 4 === 0
 *   - 3 orphan entries at period_start + i*10 days, amount 500.00
 */
import type { AgentState, AgentStateUpdate } from "@/lib/agent/state";
import { ERPEntrySchema, type ERPEntry } from "@/lib/models/reconciliation";
import { getStep } from "@/lib/models/workflow";
import { addDays, nowIso, type IsoDate } from "@/lib/dates";

export interface ExtractErpDeps {
  erpConfig: Record<string, unknown>;
  periodStart: IsoDate;
  periodEnd: IsoDate;
}

export function makeExtractErpNode(deps: ExtractErpDeps) {
  return async (state: AgentState): Promise<AgentStateUpdate> => {
    const workflow = state.workflow;
    if (workflow) {
      const step = getStep(workflow, "extract_erp");
      if (step) step.status = "running";
    }

    // In production this would call actual ERP APIs (NetSuite SuiteTalk REST,
    // QuickBooks Online, Xero, Sage). For now, generate mock entries that
    // correspond to bank transactions to exercise the matching logic.
    const erpEntries: ERPEntry[] = [];
    const bankTxns = state.bank_transactions ?? [];
    const entity =
      typeof deps.erpConfig.entity === "string"
        ? deps.erpConfig.entity
        : "MAIN";

    for (let i = 0; i < bankTxns.length; i++) {
      const txn = bankTxns[i];
      // ~70% of bank transactions have a matching ERP entry
      if (i % 10 < 7) {
        const entryAmount = i % 5 !== 0 ? txn.amount : -txn.amount;
        erpEntries.push(
          ERPEntrySchema.parse({
            source: "erp",
            date: i % 3 !== 0 ? txn.date : addDays(txn.date, 1), // sometimes 1 day off
            amount: entryAmount, // sometimes sign-flipped
            currency: txn.currency,
            description: txn.description.slice(0, 80) + (i % 4 === 0 ? " - ERP" : ""),
            reference: txn.reference,
            counterparty: txn.counterparty,
            account_code: txn.amount < 0 ? "6000" : "4000",
            entity,
            invoice_id: txn.amount > 0 ? `INV-${txn.id.slice(0, 8)}` : null,
            po_number: txn.amount < 0 ? `PO-${txn.id.slice(0, 6)}` : null,
          }),
        );
      }
    }

    // Extra ERP entries with no bank match (unreconciled ERP side)
    for (let i = 0; i < 3; i++) {
      erpEntries.push(
        ERPEntrySchema.parse({
          source: "erp",
          date: addDays(deps.periodStart, i * 10),
          amount: 500.0,
          currency: "USD",
          description: `Missing bank transaction ${i + 1}`,
          reference: `REF-MISSING-${i}`,
          account_code: "6000",
          entity,
        }),
      );
    }

    if (workflow) {
      const step = getStep(workflow, "extract_erp");
      if (step) {
        step.status = "completed";
        step.output_data = { count: erpEntries.length };
      }
    }

    console.log(`erp_entries_extracted count=${erpEntries.length}`);

    return {
      erp_entries: erpEntries,
      workflow,
      updated_at: nowIso(),
    };
  };
}
