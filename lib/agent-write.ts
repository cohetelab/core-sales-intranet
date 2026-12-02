import { createHmac, timingSafeEqual } from "node:crypto";

import { SHEET_STAGE_EDITABLE } from "./lead-fields";
import { SALES_REPS, UNASSIGNED } from "./sales-reps";

// 외부 에이전트(CORE)가 코어 세일즈를 "고치는" 창구의 규칙. 한 번에 리드 1건, 동작은 3가지로 제한한다.
// 모든 변경은 2단계: ① 미리보기(저장 안 함) → 확인 코드 받기 ② 같은 내용 + 확인 코드로 다시 요청해야 실행.
// 확인 코드는 내용에 묶인 서명(HMAC)이라 내용을 바꾸면 무효이고, 10분 뒤 만료된다.

export const CONFIRM_TTL_MS = 10 * 60 * 1000;
export const MEMO_TEXT_MAX = 300;
export const ASSIGNABLE: readonly string[] = [UNASSIGNED, ...SALES_REPS];

export type AgentAction =
  | { action: "assign"; id: string; owner: string; requestedBy: string }
  | { action: "memo"; id: string; text: string; requestedBy: string }
  | { action: "stage"; id: string; stage: string; requestedBy: string };

export type ParseResult = { ok: true; value: AgentAction } | { ok: false; error: string };

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\r\n]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, max) : "");

export function parseAgentAction(body: Record<string, unknown>): ParseResult {
  const id = clean(body.id, 40);
  if (!/^L[0-9a-f]{10}$/.test(id)) return { ok: false, error: "bad_id" };
  const requestedBy = clean(body.requestedBy, 20);
  if (!requestedBy) return { ok: false, error: "requested_by_required" };
  switch (body.action) {
    case "assign": {
      const owner = clean(body.owner, 30);
      return ASSIGNABLE.includes(owner) ? { ok: true, value: { action: "assign", id, owner, requestedBy } } : { ok: false, error: "bad_owner" };
    }
    case "memo": {
      const text = clean(body.text, MEMO_TEXT_MAX + 1);
      if (!text) return { ok: false, error: "empty_text" };
      if (text.length > MEMO_TEXT_MAX) return { ok: false, error: "text_too_long" };
      return { ok: true, value: { action: "memo", id, text, requestedBy } };
    }
    case "stage": {
      const stage = clean(body.stage, 20);
      if (stage === "성사" || stage === "계약") return { ok: false, error: "won_not_allowed" }; // 계약 전환은 금액·성사 이유를 받는 사람 화면에서만
      return (SHEET_STAGE_EDITABLE as readonly string[]).includes(stage) ? { ok: true, value: { action: "stage", id, stage, requestedBy } } : { ok: false, error: "bad_stage" };
    }
    default:
      return { ok: false, error: "bad_action" };
  }
}

const canon = (a: AgentAction) => JSON.stringify(Object.keys(a).sort().map((k) => [k, (a as Record<string, string>)[k]]));
const b64 = (buf: Buffer) => buf.toString("base64url");

export function signConfirm(a: AgentAction, secret: string, nowMs = Date.now()): string {
  const exp = String(nowMs + CONFIRM_TTL_MS);
  return `${exp}.${b64(createHmac("sha256", secret).update(`${canon(a)}|${exp}`).digest())}`;
}

export function verifyConfirm(a: AgentAction, token: unknown, secret: string, nowMs = Date.now()): boolean {
  if (typeof token !== "string" || !secret) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < nowMs) return false;
  const want = Buffer.from(b64(createHmac("sha256", secret).update(`${canon(a)}|${exp}`).digest()));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

// 메모에 붙일 줄: [CORE 12.02 요청자] 내용 (KST). 슬랙 댓글 줄과 구분되게 CORE 표시를 쓴다.
export function agentMemoLine(requestedBy: string, text: string, nowMs = Date.now()): string {
  const iso = new Date(nowMs + 9 * 3600 * 1000).toISOString();
  return `[CORE ${iso.slice(5, 7)}.${iso.slice(8, 10)} ${requestedBy}] ${text}`;
}
