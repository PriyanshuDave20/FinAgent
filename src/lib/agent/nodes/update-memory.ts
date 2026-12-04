/**
 * UPDATE_MEMORY node — persist workflow + learn into long-term memory.
 * Port of backend/app/agent/nodes/update_memory.py.
 */
import type { AgentState, AgentStateUpdate } from "@/lib/agent/state";
import type { Memory } from "@/lib/memory/interface";
import { nowIso } from "@/lib/dates";

export interface UpdateMemoryDeps {
  memory: Memory;
}

export function makeUpdateMemoryNode(deps: UpdateMemoryDeps) {
  return async (state: AgentState): Promise<AgentStateUpdate> => {
    const workflow = state.workflow;
    if (workflow) {
      await deps.memory.saveWorkflow(workflow);
    }

    const learnedPatterns = state.learned_patterns ?? [];
    const matchRules = state.match_rules ?? [];
    const reconciliationJob = state.reconciliation_job;
    const matchRate = state.match_rate ?? 0.0;

    if (learnedPatterns.length > 0) {
      const existing = await deps.memory.getLongTermList("learned_patterns");
      for (const pattern of learnedPatterns) {
        if (!existing.includes(pattern)) {
          await deps.memory.appendLongTermList("learned_patterns", pattern);
        }
      }
      console.log(`learned_patterns_saved patterns=${JSON.stringify(learnedPatterns)}`);
    }

    if (matchRules.length > 0) {
      await deps.memory.setLongTerm(
        "learned_match_rules",
        matchRules.map((r) => ({
          name: r.name,
          description: r.description,
          field_weights: r.field_weights,
          threshold: r.threshold,
        })),
      );
    }

    if (reconciliationJob) {
      const entity = reconciliationJob.entity || "default";
      const entityPatterns =
        ((await deps.memory.getLongTerm("entity_patterns")) as Record<
          string,
          { match_rates: number[]; rules_used: string[][] }
        > | null) ?? {};
      if (!(entity in entityPatterns)) {
        entityPatterns[entity] = { match_rates: [], rules_used: [] };
      }
      entityPatterns[entity].match_rates.push(matchRate);
      entityPatterns[entity].rules_used.push(matchRules.map((r) => r.name));
      if (entityPatterns[entity].match_rates.length > 10) {
        entityPatterns[entity].match_rates =
          entityPatterns[entity].match_rates.slice(-10);
      }
      await deps.memory.setLongTerm("entity_patterns", entityPatterns);
    }

    console.log(`memory_updated workflow_id=${workflow ? workflow.id : "none"}`);

    return {
      memory_updated: true,
      workflow,
      updated_at: nowIso(),
    };
  };
}
