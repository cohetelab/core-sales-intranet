import { NextResponse, after } from "next/server";

import { verifySlackSignature } from "@/lib/slack-sync";
import { handleSlackEvent } from "@/lib/slack-sync-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// 슬랙 이벤트 수신(Event Subscriptions 요청 주소). 서명이 맞는 요청만 받고, 3초 안에 200으로 답한 뒤 처리는 응답 후에 한다.
// 슬랙의 재전송(x-slack-retry-num)은 처리하지 않는다 — 처음 요청은 항상 바로 200을 돌려주므로 재전송은 중복일 뿐이다.
export async function POST(req: Request) {
  const secret = (process.env.SLACK_SIGNING_SECRET ?? "").trim();
  if (!secret) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  const raw = await req.text();
  if (raw.length > 100_000) return NextResponse.json({ error: "too_large" }, { status: 413 });
  if (!verifySlackSignature(raw, req.headers.get("x-slack-request-timestamp"), req.headers.get("x-slack-signature"), secret)) {
    return NextResponse.json({ error: "bad_signature" }, { status: 401 });
  }
  let body: { type?: string; challenge?: string; team_id?: string; event?: { type?: string } & Record<string, unknown> };
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  if (body.type === "url_verification" && typeof body.challenge === "string") return NextResponse.json({ challenge: body.challenge });
  if (req.headers.get("x-slack-retry-num")) return NextResponse.json({ ok: true, retry: "ignored" });
  if (body.type === "event_callback") after(() => handleSlackEvent(body));
  return NextResponse.json({ ok: true });
}
