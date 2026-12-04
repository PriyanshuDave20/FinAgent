/**
 * Vercel Blob memory backend (production). Same semantics as LocalFileMemory
 * but stored as blobs:
 *   - workflows/{jobId}.json        (one per job)
 *   - long_term_memory.json         (single JSON object, read-modify-write)
 */
import { get, list, put } from "@vercel/blob";
import type { Memory } from "./interface";
import { WorkflowStateSchema, type WorkflowState } from "@/lib/models/workflow";

const WORKFLOW_PREFIX = "workflows/";
const LONG_TERM_KEY = "long_term_memory.json";

const JSON_PUT_OPTIONS = {
  access: "private" as const,
  addRandomSuffix: false,
  allowOverwrite: true,
  contentType: "application/json",
};

/** Read a private blob to string; returns null when missing/unreadable. */
async function getBlobText(pathname: string): Promise<string | null> {
  try {
    const result = await get(pathname, { access: "private" });
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    return await new Response(result.stream).text();
  } catch {
    return null;
  }
}

export class VercelBlobMemory implements Memory {
  async saveWorkflow(workflow: WorkflowState): Promise<void> {
    await put(
      `${WORKFLOW_PREFIX}${workflow.job_id}.json`,
      JSON.stringify(workflow),
      JSON_PUT_OPTIONS,
    );
  }

  async getWorkflow(jobId: string): Promise<WorkflowState | null> {
    const text = await getBlobText(`${WORKFLOW_PREFIX}${jobId}.json`);
    if (!text) return null;
    try {
      return WorkflowStateSchema.parse(JSON.parse(text));
    } catch (e) {
      console.error(`workflow_load_failed job_id=${jobId} error=${String(e)}`);
      return null;
    }
  }

  async listWorkflows(): Promise<WorkflowState[]> {
    let blobs: { pathname: string }[];
    try {
      blobs = (await list({ prefix: WORKFLOW_PREFIX })).blobs;
    } catch {
      return [];
    }
    const workflows: WorkflowState[] = [];
    for (const b of blobs) {
      try {
        const text = await getBlobText(b.pathname);
        if (text) workflows.push(WorkflowStateSchema.parse(JSON.parse(text)));
      } catch (e) {
        console.error(`workflow_list_failed file=${b.pathname} error=${String(e)}`);
      }
    }
    return workflows.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  }

  private async loadLongTerm(): Promise<Record<string, unknown>> {
    const text = await getBlobText(LONG_TERM_KEY);
    if (!text) return {};
    try {
      return JSON.parse(text);
    } catch {
      return {};
    }
  }

  private async saveLongTerm(data: Record<string, unknown>): Promise<void> {
    await put(LONG_TERM_KEY, JSON.stringify(data, null, 2), JSON_PUT_OPTIONS);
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
