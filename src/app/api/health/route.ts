/** GET /api/health — port of the Python /health endpoint. */
export async function GET() {
  return Response.json({
    status: "healthy",
    service: "finops-reconciliation-agent",
  });
}
