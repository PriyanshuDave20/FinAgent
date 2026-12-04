/**
 * INITIALIZE node. Port of backend/app/agent/nodes/initialize.py.
 */
import type { AgentState, AgentStateUpdate } from "@/lib/agent/state";
import type { Memory } from "@/lib/memory/interface";
import {
  type WorkflowState,
  WorkflowStateSchema,
  WorkflowStepSchema,
} from "@/lib/models/workflow";
import { nowIso } from "@/lib/dates";

export interface InitializeDeps {
  memory: Memory;
  maxRevisions: number;
  targetMatchRate: number;
}

export function makeInitializeNode(deps: InitializeDeps) {
  return async (state: AgentState): Promise<AgentStateUpdate> => {
    const jobId = state.job_id ?? "";
    const goal = state.goal ?? "";

    const workflow: WorkflowState = WorkflowStateSchema.parse({
      job_id: jobId,
      name: `Reconciliation: ${jobId.slice(0, 8)}`,
      goal,
      steps: [
        WorkflowStepSchema.parse({
          name: "extract_bank",
          description: "Extract transactions from bank statements",
        }),
        WorkflowStepSchema.parse({
          name: "extract_erp",
          description: "Fetch entries from ERP system",
        }),
        WorkflowStepSchema.parse({
          name: "match",
          description: "Match bank transactions to ERP entries",
        }),
        WorkflowStepSchema.parse({
          name: "validate",
          description: "Validate match quality and completeness",
        }),
        WorkflowStepSchema.parse({
          name: "revise",
          description: "Revise matching rules if needed (bounded)",
        }),
        WorkflowStepSchema.parse({
          name: "exceptions",
          description: "Detect and categorize exceptions",
        }),
        WorkflowStepSchema.parse({
          name: "report",
          description: "Generate reconciliation report",
        }),
        WorkflowStepSchema.parse({
          name: "recommend",
          description: "Recommend actions for exceptions",
        }),
      ],
      context: { job_id: jobId, goal },
    });

    // Load long-term memory (learned patterns)
    const longTerm = {
      learned_rules: await deps.memory.getLongTermList("learned_match_rules"),
      merchant_categories:
        (await deps.memory.getLongTerm("merchant_categories")) ?? {},
      entity_patterns: (await deps.memory.getLongTerm("entity_patterns")) ?? {},
    };

    console.log(`workflow_initialized job_id=${jobId} goal=${goal}`);

    return {
      workflow,
      revision_count: 0,
      max_revisions: deps.maxRevisions,
      target_match_rate: deps.targetMatchRate,
      match_rate: 0.0,
      context: { job_id: jobId, goal },
      memory: {},
      long_term_memory: longTerm,
      errors: [],
      needs_human_review: false,
      review_reason: "",
      created_at: nowIso(),
      updated_at: nowIso(),
    };
  };
}
