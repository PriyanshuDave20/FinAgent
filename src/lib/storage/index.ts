/**
 * Statement file storage. Uploads PDFs to Vercel Blob when credentials are
 * available, otherwise writes to the local data directory.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { put } from "@vercel/blob";
import { config } from "@/lib/config";

/**
 * Extract a safe basename handling both "/" and "\" separators (the Python
 * version's `split("/")` broke on Windows paths).
 */
export function safeBaseName(name: string): string {
  const parts = name.split(/[/\\]/);
  return parts[parts.length - 1];
}

function blobCredentialsPresent(): boolean {
  if (process.env.BLOB_READ_WRITE_TOKEN) return true;
  return Boolean(process.env.VERCEL_OIDC_TOKEN && process.env.BLOB_STORE_ID);
}

export interface StoredStatement {
  /** Statement id derived from the file name (no .pdf suffix). */
  statementId: string;
  /** Storage key or local path (used for logs / audit). */
  key: string;
  bytes: Uint8Array;
}

export async function uploadStatement(
  jobId: string,
  file: File,
): Promise<StoredStatement> {
  const base = safeBaseName(file.name);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const statementId = base.replace(/\.pdf$/i, "");

  if (blobCredentialsPresent()) {
    const key = `uploads/${jobId}_${base}`;
    await put(key, Buffer.from(bytes), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/pdf",
    });
    return { statementId, key, bytes };
  }

  const dir = path.join(config.dataDir, "uploads");
  await fs.mkdir(dir, { recursive: true });
  const key = path.join(dir, `${jobId}_${base}`);
  await fs.writeFile(key, bytes);
  return { statementId, key, bytes };
}
