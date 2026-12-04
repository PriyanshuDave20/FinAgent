/**
 * EXTRACT_BANK node. Port of backend/app/agent/nodes/extract_bank.py.
 * Statement ids are precomputed from file basenames (the Python version's
 * `split("/")` broke on Windows paths).
 */
import type { AgentState, AgentStateUpdate } from "@/lib/agent/state";
import type { BankStatementProcessor } from "@/lib/pdf/bank-statement-processor";
import { BankTransactionSchema } from "@/lib/models/reconciliation";
import { getStep } from "@/lib/models/workflow";
import { nowIso } from "@/lib/dates";

export interface StatementFile {
  statementId: string;
  bytes: Uint8Array;
}

export interface ExtractBankDeps {
  processor: BankStatementProcessor;
  statementFiles: StatementFile[];
}

export function makeExtractBankNode(deps: ExtractBankDeps) {
  return async (state: AgentState): Promise<AgentStateUpdate> => {
    const workflow = state.workflow;
    if (workflow) {
      const step = getStep(workflow, "extract_bank");
      if (step) step.status = "running";
    }

    const bankTransactions = [];

    for (const file of deps.statementFiles) {
      try {
        const rawTransactions = await deps.processor.parseTransactions(
          file.bytes,
          file.statementId,
        );

        for (const raw of rawTransactions) {
          // Categorize
          const [category, confidence] =
            deps.processor.categorizeTransaction(raw.description);

          bankTransactions.push(
            BankTransactionSchema.parse({
              id: raw.id,
              source: "bank_statement",
              date: raw.date,
              amount: Number(raw.amount),
              currency: "USD", // TODO: detect from statement
              description: raw.description,
              reference: null,
              category,
              category_confidence: confidence,
              raw_data: raw.raw ?? {},
              statement_id: file.statementId,
              statement_page: raw.statement_page,
            }),
          );
        }
      } catch (e) {
        console.error(
          `bank_extraction_failed file=${file.statementId} error=${String(e)}`,
        );
        (state.errors ??= []).push(
          `Failed to extract ${file.statementId}: ${String(e)}`,
        );
      }
    }

    if (workflow) {
      const step = getStep(workflow, "extract_bank");
      if (step) {
        step.status = "completed";
        step.output_data = { count: bankTransactions.length };
      }
    }

    console.log(`bank_transactions_extracted count=${bankTransactions.length}`);

    return {
      bank_transactions: bankTransactions,
      errors: state.errors ?? [],
      workflow,
      updated_at: nowIso(),
    };
  };
}
