import { filterLeads } from "@/lib/agent-api";
import { withAgentLeads } from "@/lib/agent-api-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET /api/agent/leads?owner=Connor&stage=계약&q=상호&since=2026-11-01&closed=no|yes|all&limit=50
// 외부 에이전트용 읽기 전용(Authorization: Bearer AGENT_API_TOKEN). 연락처(전화·이메일)는 내보내지 않는다.
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const limit = Math.min(Math.max(Number(p.get("limit") ?? 50) || 50, 1), 200);
  const closed = p.get("closed");
  return withAgentLeads(req, (leads, fetchedAt) => {
    const hit = filterLeads(leads, {
      owner: p.get("owner") ?? undefined,
      stage: p.get("stage") ?? undefined,
      q: p.get("q") ?? undefined,
      since: p.get("since") ?? undefined,
      closed: closed === "yes" || closed === "all" ? closed : "no",
    }).sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
    return { fetchedAt, matched: hit.length, returned: Math.min(hit.length, limit), leads: hit.slice(0, limit) };
  });
}
