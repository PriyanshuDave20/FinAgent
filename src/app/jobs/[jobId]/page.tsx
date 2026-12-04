import { notFound } from "next/navigation";
import { getJobStatus } from "@/lib/status";
import { JobDetail } from "@/components/job-detail";

export const dynamic = "force-dynamic";

export default async function JobDetailPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = await params;
  const status = await getJobStatus(jobId);
  if (!status) notFound();
  return <JobDetail initial={status} />;
}
