/** Port of test_reconciliation_graph_compiles + an end-to-end invoke. */
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { buildReconciliationGraph } from "@/lib/agent/graph";
import { LocalFileMemory } from "@/lib/memory/local";
import { BankStatementProcessor } from "@/lib/pdf/bank-statement-processor";

describe("reconciliation graph", () => {
  let dataDir: string;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(tmpdir(), "finagent-graph-"));
  });

  it("compiles with all 10 nodes", () => {
    const graph = buildReconciliationGraph({
      memory: new LocalFileMemory(dataDir),
      processor: new BankStatementProcessor(),
      statementFiles: [],
      erpConfig: {},
      periodStart: "2024-01-01",
      periodEnd: "2024-01-31",
      maxRevisions: 3,
      targetMatchRate: 0.9,
    });
    const nodeIds = graph.getGraph().nodes;
    const names = Object.values(nodeIds).map((n) => n.name);
    for (const expected of [
      "initialize",
      "extract_bank",
      "extract_erp",
      "match",
      "validate",
      "revise",
      // Python named these nodes "exceptions"/"report"; LangGraph.js forbids
      // node names that collide with state channels, so they are renamed here.
      "detect_exceptions",
      "generate_report",
      "recommend",
      "update_memory",
    ]) {
      expect(names).toContain(expected);
    }
  });

  it("runs end-to-end with no statements (bounded revision loop terminates)", async () => {
    const memory = new LocalFileMemory(dataDir);
    const graph = buildReconciliationGraph({
      memory,
      processor: new BankStatementProcessor(),
      statementFiles: [],
      erpConfig: {},
      periodStart: "2024-01-01",
      periodEnd: "2024-01-31",
      maxRevisions: 3,
      targetMatchRate: 0.9,
    });

    const final = await graph.invoke(
      {
        job_id: "job-e2e",
        goal: "test goal",
        bank_transactions: [],
        erp_entries: [],
        match_rules: [],
        match_results: [],
        exceptions: [],
        revision_count: 0,
        max_revisions: 3,
        match_rate: 0.0,
        target_match_rate: 0.9,
        context: {},
        memory: {},
        long_term_memory: {},
        errors: [],
        needs_human_review: false,
        review_reason: "",
      },
      { recursionLimit: 60 },
    );

    // All 8 workflow steps completed
    expect(final.workflow).toBeDefined();
    expect(final.workflow?.steps.map((s) => s.status)).toEqual(
      Array(8).fill("completed"),
    );

    // match_rate 0 with no bank transactions → max revisions → needs_review
    expect(final.match_rate).toBe(0);
    expect(final.revision_count).toBe(3);
    expect(final.next_action).toBe("complete");
    expect(final.workflow?.status).toBe("needs_review");

    // The 3 orphan ERP entries produce exceptions
    expect(final.exceptions.length).toBe(3);
    expect(final.exceptions.every((e) => e.severity === "high")).toBe(true);

    // Report + recommendations + memory persistence
    expect(final.report?.job_id).toBe("job-e2e");
    expect(final.memory_updated).toBe(true);

    // entity_patterns is only written when a reconciliation_job is present
    // (same as the Python update_memory node) — none was supplied here.
    expect(await memory.getLongTerm("entity_patterns")).toBeUndefined();

    const persisted = await memory.getWorkflow("job-e2e");
    expect(persisted).not.toBeNull();
  });
});
