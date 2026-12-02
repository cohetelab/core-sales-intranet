import { NextResponse } from "next/server";

import { agentTokenOk, opaqueId } from "@/lib/agent-api";
import { agentMemoLine, parseAgentAction, signConfirm, verifyConfirm, type AgentAction } from "@/lib/agent-write";
import { alreadyInMemo, appendMemo } from "@/lib/slack-sync";
import { devNote } from "@/lib/slack-sync-server";
import { assignOwners, getSnapshot, setSheetStage, SheetError, writeFields } from "@/lib/sheet-source";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// POST /api/agent/actions — 외부 에이전트(CORE)가 리드 1건을 고친다. Authorization: Bearer AGENT_WRITE_TOKEN (읽기 토큰과 다른 값).
// 본문: { action: "assign"|"memo"|"stage", id(조회 API가 준 id), owner | text | stage, requestedBy(요청한 사람 이름), confirm? }
// confirm 이 없으면 저장하지 않고 미리보기 + 확인 코드(10분)만 돌려준다. 같은 내용에 그 코드를 붙여 다시 보내야 실행된다.
const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (list.length >= 20) {
    hits.set(ip, list);
    return true;
  }
  list.push(now);
  hits.set(ip, list);
  return false;
}

export async function POST(req: Request) {
  const secret = (process.env.AGENT_WRITE_TOKEN ?? "").trim();
  if (secret.length < 16) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  if (!agentTokenOk(req.headers.get("authorization"), secret)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  if (limited(ip)) return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 5000) return NextResponse.json({ error: "too_large" }, { status: 413 });
    body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("bad");
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const parsed = parseAgentAction(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const act: AgentAction = parsed.value;

  try {
    const snap = await getSnapshot({ fresh: true });
    const customer = snap.customers.find((c) => opaqueId(c.id) === act.id);
    if (!customer) return NextResponse.json({ error: "lead_not_found" }, { status: 404 });
    const realId = customer.id;
    const raw = snap.meta[realId]?.raw ?? {};

    let preview: string;
    if (act.action === "assign") preview = `${customer.company}: 담당자 ${customer.owner} → ${act.owner}`;
    else if (act.action === "stage") preview = `${customer.company}: 시트 단계 → ${act.stage}`;
    else preview = `${customer.company}: 메모에 한 줄 추가 — ${agentMemoLine(act.requestedBy, act.text)}`;

    if (body.confirm === undefined) {
      return NextResponse.json({ executed: false, preview, confirm: signConfirm(act, secret), expiresInSeconds: 600, next: "요청한 사람에게 이 미리보기를 보여 주고 동의를 받은 뒤, 같은 본문에 confirm 값을 붙여 다시 보내세요." });
    }
    if (!verifyConfirm(act, body.confirm, secret)) return NextResponse.json({ error: "bad_or_expired_confirm", hint: "내용이 바뀌었거나 10분이 지났습니다. confirm 없이 다시 보내 미리보기를 새로 받으세요." }, { status: 400 });

    let ok = false;
    let reason: string | undefined;
    if (act.action === "assign") {
      const r = await assignOwners([realId], act.owner, "CORE");
      ok = Boolean(r[realId]?.ok);
      reason = r[realId]?.reason;
    } else if (act.action === "stage") {
      const r = await setSheetStage([realId], act.stage, "CORE");
      ok = Boolean(r[realId]?.ok);
      reason = r[realId]?.reason ?? r[realId]?.detail;
    } else {
      const line = agentMemoLine(act.requestedBy, act.text);
      const current = raw.memo ?? "";
      if (alreadyInMemo(current, line)) return NextResponse.json({ executed: true, changed: false, result: "이미 같은 내용이 메모에 있어 추가하지 않았습니다." });
      const next = appendMemo(current, line);
      if (next === null) return NextResponse.json({ error: "memo_full", hint: "메모가 1000자를 넘어 추가할 수 없습니다. 시트에서 직접 정리해 주세요." }, { status: 409 });
      const r = await writeFields(realId, { memo: next }, { memo: current }, "CORE");
      ok = Boolean(r.memo?.ok);
      reason = r.memo?.reason;
    }
    await devNote(ok ? `CORE 요청(${act.requestedBy}) 실행: ${preview.slice(0, 160)}` : `CORE 요청(${act.requestedBy}) 실패(${reason ?? "unknown"}): ${customer.company}`);
    if (!ok) return NextResponse.json({ executed: false, error: "write_failed", reason }, { status: 409 });
    return NextResponse.json({ executed: true, changed: true, result: preview });
  } catch (error) {
    console.error("agent-actions: failed", error instanceof SheetError ? error.code : "server_error");
    return NextResponse.json({ error: "sheet_error" }, { status: 502 });
  }
}
