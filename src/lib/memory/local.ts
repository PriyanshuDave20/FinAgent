/**
 * File-based local memory (dev fallback). Port of backend/app/memory/local.py.
 * Layout: {dataDir}/workflows/{jobId}.json + {dataDir}/long_term_memory.json
 *
 * Keyed by job_id — fixes the Python bug where workflows were saved under
 * workflow.id but looked up by job_id (detail endpoint could only 404).
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import type { Memory } from "./interface";
import { WorkflowStateSchema, type WorkflowState } from "@/lib/models/workflow";

export class LocalFileMemory implements Memory {
  private readonly workflowsDir: string;
  private readonly longTermFile: string;

  constructor(dataDir: string) {
    this.workflowsDir = path.join(dataDir, "workflows");
    this.longTermFile = path.join(dataDir, "long_term_memory.json");
  }

  private async ensureDirs(): Promise<void> {
    await fs.mkdir(this.workflowsDir, { recursive: true });
  }

  private async loadLongTerm(): Promise<Record<string, unknown>> {
    try {
      return JSON.parse(await fs.readFile(this.longTermFile, "utf-8"));
    } catch {
      return {};
    }
  }

  private async saveLongTerm(data: Record<string, unknown>): Promise<void> {
    await this.ensureDirs();
    await fs.writeFile(this.longTermFile, JSON.stringify(data, null, 2));
  }

  async saveWorkflow(workflow: WorkflowState): Promise<void> {
    await this.ensureDirs();
    const file = path.join(this.workflowsDir, `${workflow.job_id}.json`);
    await fs.writeFile(file, JSON.stringify(workflow, null, 2));
  }

  async getWorkflow(jobId: string): Promise<WorkflowState | null> {
    const file = path.join(this.workflowsDir, `${jobId}.json`);
    try {
      const text = await fs.readFile(file, "utf-8");
      return WorkflowStateSchema.parse(JSON.parse(text));
    } catch {
      return null;
    }
  }

  async listWorkflows(): Promise<WorkflowState[]> {
    let files: string[];
    try {
      files = await fs.readdir(this.workflowsDir);
    } catch {
      return [];
    }
    const workflows: WorkflowState[] = [];
    for (const f of files.filter((f) => f.endsWith(".json"))) {
      try {
        const text = await fs.readFile(path.join(this.workflowsDir, f), "utf-8");
        workflows.push(WorkflowStateSchema.parse(JSON.parse(text)));
      } catch (e) {
        console.error(`workflow_list_failed file=${f} error=${String(e)}`);
      }
    }
    return workflows.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  }

  async setLongTerm(key: string, value: unknown): Promise<void> {
    const data = await this.loadLongTerm();
    data[key] = value;
    await this.saveLongTerm(data);
  }

  async getLongTerm(key: string): Promise<unknown> {
    const data = await this.loadLongTerm();
    return data[key];
  }

  async appendLongTermList(key: string, value: unknown): Promise<void> {
    const data = await this.loadLongTerm();
    if (!(key in data)) {
      data[key] = [];
    } else if (!Array.isArray(data[key])) {
      // Python quirk preserved: coerce a non-list value to a single-element list
      data[key] = [data[key]];
    }
    (data[key] as unknown[]).push(value);
    await this.saveLongTerm(data);
  }

  async getLongTermList(key: string): Promise<unknown[]> {
    const data = await this.loadLongTerm();
    const val = data[key];
    if (val === undefined) return [];
    return Array.isArray(val) ? val : [val];
  }
}
