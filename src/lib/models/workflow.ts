/**
 * Workflow state machine models.
 * Port of backend/app/models/workflow.py (Pydantic methods → functions that
 * mutate the state object, matching the Python call sites inside nodes).
 */
import { z } from "zod";
import { nowIso } from "@/lib/dates";

export const STEP_STATUSES = [
  "pending",
  "running",
  "completed",
  "failed",
  "skipped",
  "needs_review",
] as const;
export type StepStatus = (typeof STEP_STATUSES)[number];

export const WorkflowStepSchema = z.object({
  id: z.string().default(() => crypto.randomUUID()),
  name: z.string(),
  description: z.string(),
  status: z.enum(STEP_STATUSES).default("pending"),
  input_data: z.record(z.string(), z.unknown()).default({}),
  output_data: z.record(z.string(), z.unknown()).default({}),
  error: z.string().nullish().default(null),
  started_at: z.string().nullish().default(null),
  completed_at: z.string().nullish().default(null),
  retry_count: z.number().int().default(0),
  max_retries: z.number().int().default(3),
});
export type WorkflowStep = z.infer<typeof WorkflowStepSchema>;

export const WorkflowStateSchema = z.object({
  id: z.string().default(() => crypto.randomUUID()),
  job_id: z.string(),
  name: z.string(),
  goal: z.string(),
  steps: z.array(WorkflowStepSchema).default([]),
  current_step: z.number().int().default(0),
  status: z.enum(STEP_STATUSES).default("pending"),
  context: z.record(z.string(), z.unknown()).default({}),
  memory: z.record(z.string(), z.unknown()).default({}),
  created_at: z.string().default(() => new Date().toISOString()),
  updated_at: z.string().default(() => new Date().toISOString()),
  completed_at: z.string().nullish().default(null),
});
export type WorkflowState = z.infer<typeof WorkflowStateSchema>;

// ---------------------------------------------------------------------------
// WorkflowState methods → functions (mutate the passed state, like Python)
// ---------------------------------------------------------------------------

export function getStep(wf: WorkflowState, name: string): WorkflowStep | undefined {
  return wf.steps.find((s) => s.name === name);
}

export function addStep(wf: WorkflowState, name: string, description: string): WorkflowStep {
  const step = WorkflowStepSchema.parse({ name, description });
  wf.steps.push(step);
  return step;
}

export function advance(wf: WorkflowState): WorkflowStep | null {
  if (wf.current_step < wf.steps.length) {
    const step = wf.steps[wf.current_step];
    step.status = "running";
    step.started_at = nowIso();
    return step;
  }
  return null;
}

export function completeStep(wf: WorkflowState, output?: Record<string, unknown>): void {
  if (wf.current_step < wf.steps.length) {
    const step = wf.steps[wf.current_step];
    step.status = "completed";
    step.completed_at = nowIso();
    if (output) step.output_data = output;
    wf.current_step += 1;
    wf.updated_at = nowIso();
  }
}

export function failStep(wf: WorkflowState, error: string): void {
  if (wf.current_step < wf.steps.length) {
    const step = wf.steps[wf.current_step];
    step.status = "failed";
    step.error = error;
    step.completed_at = nowIso();
    wf.status = "failed";
    wf.updated_at = nowIso();
  }
}

export function needsReview(wf: WorkflowState, reason: string): void {
  wf.status = "needs_review";
  wf.context["review_reason"] = reason;
  wf.updated_at = nowIso();
}

export function isComplete(wf: WorkflowState): boolean {
  return wf.current_step >= wf.steps.length;
}
