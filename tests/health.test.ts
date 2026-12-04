/** Port of test_health_endpoint. */
import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/health/route";

describe("GET /api/health", () => {
  it("returns the exact health payload", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, string>;
    expect(body).toEqual({
      status: "healthy",
      service: "finops-reconciliation-agent",
    });
  });
});
