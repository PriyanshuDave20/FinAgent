/**
 * Reconciliation workflow graph. Port of backend/app/agent/graph.py.
 *
 * Topology: initialize → extract_bank → extract_erp → match → validate
 *   validate -(next_action=="revise")-> revise → match   (bounded loop)
 *   validate -(otherwise)------------> exceptions → report → recommend → update_memory → END
 */
import { END, START, StateGraph } from "@langchain/langgraph";
import { AgentStateAnnotation, type AgentState } from "./state";
import type { Memory } from "@/lib/memory/interface";
import type { BankStatementProcessor } from "@/lib/pdf/bank-statement-processor";
import type { StatementFile } from "./nodes/extract-bank";
import type { IsoDate } from "@/lib/dates";
import {
  makeDetectExceptionsNode,
  makeExtractBankNode,
  makeExtractErpNode,
  makeGenerateReportNode,
  makeInitializeNode,
  makeMatchTransactionsNode,
  makeRecommendActionsNode,
  makeReviseRulesNode,
  makeUpdateMemoryNode,
  makeValidateMatchesNode,
} from "./nodes";

export interface GraphDeps {
  memory: Memory;
  processor: BankStatementProcessor;
  statementFiles: StatementFile[];
  erpConfig: Record<string, unknown>;
  periodStart: IsoDate;
  periodEnd: IsoDate;
  maxRevisions: number;
  targetMatchRate: number;
}

export function buildReconciliationGraph(deps: GraphDeps) {
  const graph = new StateGraph(AgentStateAnnotation)
    .addNode("initialize", makeInitializeNode(deps))
    .addNode("extract_bank", makeExtractBankNode(deps))
    .addNode("extract_erp", makeExtractErpNode(deps))
    .addNode("match", makeMatchTransactionsNode())
    .addNode("validate", makeValidateMatchesNode())
    .addNode("revise", makeReviseRulesNode())
    // Node names must not collide with state channels in LangGraph.js
    // (Python allowed "exceptions"/"report" nodes next to same-named keys).
    .addNode("detect_exceptions", makeDetectExceptionsNode())
    .addNode("generate_report", makeGenerateReportNode())
    .addNode("recommend", makeRecommendActionsNode())
    .addNode("update_memory", makeUpdateMemoryNode(deps))
    .addEdge(START, "initialize")
    .addEdge("initialize", "extract_bank")
    .addEdge("extract_bank", "extract_erp")
    .addEdge("extract_erp", "match")
    .addEdge("match", "validate")
    .addConditionalEdges(
      "validate",
      (state: AgentState) => (state.next_action === "revise" ? "revise" : "detect_exceptions"),
      { revise: "revise", detect_exceptions: "detect_exceptions" },
    )
    .addEdge("revise", "match")
    .addEdge("detect_exceptions", "generate_report")
    .addEdge("generate_report", "recommend")
    .addEdge("recommend", "update_memory")
    .addEdge("update_memory", END);

  return graph.compile();
}
