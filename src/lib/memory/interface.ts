/**
 * Memory interface. Port of backend/app/memory/interface.py (Protocol → TS
 * interface; all methods async because the Vercel Blob backend is async).
 */
import type { WorkflowState } from "@/lib/models/workflow";

export interface Memory {
  saveWorkflow(workflow: WorkflowState): Promise<void>;
  /** Look up a persisted workflow by job id. */
  getWorkflow(jobId: string): Promise<WorkflowState | null>;
  /** All workflows, newest (created_at) first. */
  listWorkflows(): Promise<WorkflowState[]>;
  setLongTerm(key: string, value: unknown): Promise<void>;
  getLongTerm(key: string): Promise<unknown>;
  appendLongTermList(key: string, value: unknown): Promise<void>;
  getLongTermList(key: string): Promise<unknown[]>;
}
