/** Port of test_workflow_state. */
import { describe, expect, it } from "vitest";
import {
  addStep,
  advance,
  completeStep,
  WorkflowStateSchema,
} from "@/lib/models/workflow";

describe("WorkflowState", () => {
  it("supports the addStep / advance / completeStep lifecycle", () => {
    const wf = WorkflowStateSchema.parse({
      job_id: "job-1",
      name: "Test workflow",
      goal: "Test goal",
    });

    addStep(wf, "step1", "First step");
    expect(wf.steps).toHaveLength(1);

    const step = advance(wf);
    expect(step?.status).toBe("running");
    expect(step?.started_at).toBeTruthy();

    completeStep(wf, { count: 5 });
    expect(wf.steps[0].status).toBe("completed");
    expect(wf.steps[0].output_data).toEqual({ count: 5 });
    expect(wf.current_step).toBe(1);
  });
});
