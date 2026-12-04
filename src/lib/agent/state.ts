/**
 * LangGraph agent state. Port of backend/app/agent/state.py (TypedDict →
 * LangGraph.js Annotation.Root).
 *
 * The Python version never declared several keys its nodes returned
 * (next_action, validation, validation_reason, learned_patterns,
 * recommendations, memory_updated) — they are declared explicitly here.
 *
 * No reducers: channels are last-value-wins, matching the Python TypedDict
 * graph semantics where each node returns whole replacement values.
 */
import { Annotation } from "@langchain/langgraph";
import type {
  BankTransaction,
  ERPEntry,
  ExceptionItem,
  MatchResult,
  MatchRule,
  Recommendation,
  ReconciliationJob,
  ReconciliationReport,
  ValidationInfo,
} from "@/lib/models/reconciliation";
import type { WorkflowState } from "@/lib/models/workflow";

export const AgentStateAnnotation = Annotation.Root({
  // Input
  job_id: Annotation<string>,
  goal: Annotation<string>,

  // Workflow tracking
  workflow: Annotation<WorkflowState | undefined>,
  reconciliation_job: Annotation<ReconciliationJob | undefined>,

  // Extracted data
  bank_transactions: Annotation<BankTransaction[]>,
  erp_entries: Annotation<ERPEntry[]>,

  // Matching
  match_rules: Annotation<MatchRule[]>,
  match_results: Annotation<MatchResult[]>,

  // Results
  exceptions: Annotation<ExceptionItem[]>,
  report: Annotation<ReconciliationReport | undefined>,

  // Iteration control (bounded revision)
  revision_count: Annotation<number>,
  max_revisions: Annotation<number>,
  match_rate: Annotation<number>,
  target_match_rate: Annotation<number>,

  // Context & memory
  context: Annotation<Record<string, unknown>>,
  memory: Annotation<Record<string, unknown>>,
  long_term_memory: Annotation<Record<string, unknown>>,

  // Error handling
  errors: Annotation<string[]>,
  needs_human_review: Annotation<boolean>,
  review_reason: Annotation<string>,

  // Metadata
  created_at: Annotation<string>,
  updated_at: Annotation<string>,

  // Node outputs (previously undeclared in the Python TypedDict)
  validation: Annotation<ValidationInfo | undefined>,
  next_action: Annotation<"revise" | "complete" | undefined>,
  validation_reason: Annotation<string | undefined>,
  learned_patterns: Annotation<string[]>,
  recommendations: Annotation<Recommendation[] | undefined>,
  memory_updated: Annotation<boolean | undefined>,
});

export type AgentState = typeof AgentStateAnnotation.State;
export type AgentStateUpdate = Partial<AgentState>;
