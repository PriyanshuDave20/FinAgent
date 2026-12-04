/**
 * GET /api/reconciliation/jobs/{jobId}
 * Port of the Python get_job_status endpoint (same response shape).
 */
import { getJobStatus } from "@/lib/status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await params;
  const status = await getJobStatus(jobId);
  if (!status) {
    return Response.json({ detail: "Job not found" }, { status: 404 });
  }
  return Response.json(status);
}
