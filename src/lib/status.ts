/**
 * Shared job-status shape used by both the API route and the dashboard page.
 * Port of the Python JobStatusResponse mapping.
 */
import { getMemory } from "@/lib/memory";
import type {
  Recommendation,
  ReconciliationReport,
} from "@/lib/models/reconciliation";

export interface JobStepStatus {
  name: string;
  status: string;
  output: Record<string, unknown>;
}

export interface JobStatusPayload {
  job_id: string;
  status: string;
  match_rate: number;
  exceptions_count: number;
  report: ReconciliationReport | Record<string, unknown> | null;
  recommendations: Recommendation[];
  workflow_steps: JobStepStatus[];
  /** Present when the run failed before results were persisted. */
  error?: string;
  review_reason?: string;
}

export async function getJobStatus(
  jobId: string,
): Promise<JobStatusPayload | null> {
  const workflow = await getMemory().getWorkflow(jobId);
  if (!workflow) return null;

  const exceptions = workflow.context["exceptions"];
  const matchRate =
    typeof workflow.context["match_rate"] === "number"
      ? (workflow.context["match_rate"] as number)
      : 0.0;

  return {
    job_id: jobId,
    status: workflow.status,
    match_rate: matchRate,
    exceptions_count: Array.isArray(exceptions) ? exceptions.length : 0,
    report: (workflow.context["report"] as ReconciliationReport) ?? null,
    recommendations: (workflow.context["recommendations"] as Recommendation[]) ?? [],
    workflow_steps: workflow.steps.map((s) => ({
      name: s.name,
      status: s.status,
      output: s.output_data,
    })),
    error:
      typeof workflow.context["error"] === "string"
        ? (workflow.context["error"] as string)
        : undefined,
    review_reason:
      typeof workflow.context["review_reason"] === "string"
        ? (workflow.context["review_reason"] as string)
        : undefined,
  };
}
