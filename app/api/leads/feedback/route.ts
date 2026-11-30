import { NextResponse } from "next/server";

import { qaWebhookUrl } from "@/lib/digest-server";
import { sameOrigin, sessionUser } from "@/lib/leads-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// QA 화면의 '제출': 팀원이 적은 문제·요청을 이름·시각과 함께 팀 슬랙(QA_SLACK_WEBHOOK_URL, 없으면 SLACK_WEBHOOK_URL)에 올린다.
// 로그인한 사람이면 로그인 이름을, 아니면 화면에 적은 이름을 쓴다. 같은 IP는 1분에 5건까지만 받는다.
const NOTE_MAX = 2000;
const hits = new Map<string, number[]>();

function limited(ip: string) {
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (list.length >= 5) {
    hits.set(ip, list);
    return true;
  }
  list.push(now);
  hits.set(ip, list);
  return false;
}

// 슬랙의 멘션·링크 문법을 막는다(@here, <!channel>, <url|text> 등이 글자 그대로 보이게)
const plain = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const url = qaWebhookUrl();
  if (!url) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  if (limited(ip)) return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  let name = "";
  let note = "";
  let checked = "";
  try {
    const raw = await req.text();
    if (raw.length > 8000) return NextResponse.json({ error: "too_large" }, { status: 413 });
    const body = JSON.parse(raw) as { name?: unknown; note?: unknown; checked?: unknown };
    name = String(body.name ?? "").trim().slice(0, 20);
    note = String(body.note ?? "").trim();
    checked = String(body.checked ?? "").trim().slice(0, 40);
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  if (!note) return NextResponse.json({ error: "empty" }, { status: 400 });
  if (note.length > NOTE_MAX) return NextResponse.json({ error: "too_long" }, { status: 400 });
  const author = sessionUser(req) ?? name;
  if (!author) return NextResponse.json({ error: "name_required" }, { status: 400 });

  const text = [`*코어 세일즈 QA 의견* · ${plain(author)}`, plain(note), checked ? `_점검한 항목 ${plain(checked)}_` : ""].filter(Boolean).join("\n");
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
    });
    const body = (await res.text()).trim().slice(0, 100);
    if (!res.ok || body !== "ok") return NextResponse.json({ error: "slack_failed" }, { status: 502 });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "slack_failed" }, { status: 502 });
  }
}
