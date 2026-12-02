import { summarize } from "@/lib/agent-api";
import { withAgentLeads } from "@/lib/agent-api-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET /api/agent/summary — 단계별·담당자별 건수와 계약 건수·금액(종료 제외). Authorization: Bearer AGENT_API_TOKEN
export async function GET(req: Request) {
  return withAgentLeads(req, (leads, fetchedAt) => ({ fetchedAt, ...summarize(leads) }));
}
