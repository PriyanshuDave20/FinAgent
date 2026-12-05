"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Client poller for the finance job detail page. The page is an RSC that
 * reads memory directly, so polling = router.refresh() every 3s while the
 * job is still pending/running (same cadence as job-detail.tsx's fetch
 * loop). Renders nothing.
 */
export function FinanceDetailPoller({
  active,
}: {
  jobId: string;
  active: boolean;
}) {
  const router = useRouter();

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(timer);
  }, [active, router]);

  return null;
}
