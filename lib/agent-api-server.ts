import "server-only";

import { NextResponse } from "next/server";

import { agentTokenOk, toAgentLead, type AgentLead } from "@/lib/agent-api";
import { getSnapshot, SheetError } from "@/lib/sheet-source";

// 에이전트용 읽기 전용 창구의 공통 처리: 토큰 확인 → IP별 호출 제한(분당 60회) → 시트 읽기(10초 캐시)
const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (list.length >= 60) {
    hits.set(ip, list);
    return true;
  }
  list.push(now);
  hits.set(ip, list);
  return false;
}

export async function withAgentLeads(req: Request, handler: (leads: AgentLead[], fetchedAt: string) => unknown) {
  const token = process.env.AGENT_API_TOKEN;
  if (!token || token.trim().length < 16) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  if (!agentTokenOk(req.headers.get("authorization"), token)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  if (limited(ip)) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  try {
    const snap = await getSnapshot({});
    const leads = snap.customers.map((c) => toAgentLead(c, snap.meta[c.id]?.raw));
    return NextResponse.json(handler(leads, snap.fetchedAt), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("agent-api: failed", error instanceof SheetError ? error.code : "server_error");
    return NextResponse.json({ error: "sheet_error" }, { status: 502 });
  }
}
