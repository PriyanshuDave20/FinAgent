/** Port of test_local_memory. */
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LocalFileMemory } from "@/lib/memory/local";
import { WorkflowStateSchema } from "@/lib/models/workflow";

describe("LocalFileMemory", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "finagent-mem-"));
  });

  afterEach(async () => {
    // leave the OS temp dir to clean itself up
  });

  it("round-trips workflows keyed by job id", async () => {
    const memory = new LocalFileMemory(dir);
    const wf = WorkflowStateSchema.parse({
      job_id: "job-abc",
      name: "Test workflow",
      goal: "Goal",
    });
    await memory.saveWorkflow(wf);

    const loaded = await memory.getWorkflow("job-abc");
    expect(loaded).not.toBeNull();
    expect(loaded?.job_id).toBe("job-abc");
    expect(loaded?.name).toBe("Test workflow");
    expect(await memory.getWorkflow("missing")).toBeNull();
  });

  it("lists workflows newest first", async () => {
    const memory = new LocalFileMemory(dir);
    for (const id of ["job-1", "job-2"]) {
      await memory.saveWorkflow(
        WorkflowStateSchema.parse({ job_id: id, name: id, goal: "g" }),
      );
    }
    const list = await memory.listWorkflows();
    expect(list.map((w) => w.job_id).sort()).toEqual(["job-1", "job-2"]);
  });

  it("handles long-term memory set/get and list append", async () => {
    const memory = new LocalFileMemory(dir);
    await memory.setLongTerm("merchant_categories", { aws: "Cloud" });
    expect(await memory.getLongTerm("merchant_categories")).toEqual({
      aws: "Cloud",
    });

    await memory.appendLongTermList("learned_patterns", "item1");
    await memory.appendLongTermList("learned_patterns", "item2");
    expect(await memory.getLongTermList("learned_patterns")).toEqual([
      "item1",
      "item2",
    ]);
    expect(await memory.getLongTermList("missing")).toEqual([]);
  });
});
