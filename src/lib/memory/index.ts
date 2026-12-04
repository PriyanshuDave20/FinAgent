/**
 * Memory factory. Uses Vercel Blob when credentials are present (Vercel sets
 * BLOB_READ_WRITE_TOKEN for connected stores; `vercel env pull` provides OIDC
 * vars locally), otherwise falls back to local files so `next dev` works with
 * zero setup.
 */
import type { Memory } from "./interface";
import { LocalFileMemory } from "./local";
import { VercelBlobMemory } from "./blob";
import { config } from "@/lib/config";

function blobCredentialsPresent(): boolean {
  if (process.env.BLOB_READ_WRITE_TOKEN) return true;
  // `vercel env pull` shape: OIDC token + connected store id
  return Boolean(process.env.VERCEL_OIDC_TOKEN && process.env.BLOB_STORE_ID);
}

let cached: Memory | null = null;

export function getMemory(): Memory {
  if (cached) return cached;
  const backend = process.env.MEMORY_BACKEND;
  const useBlob =
    backend === "blob" || (backend !== "local" && blobCredentialsPresent());
  cached = useBlob ? new VercelBlobMemory() : new LocalFileMemory(config.dataDir);
  return cached;
}
