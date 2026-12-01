import { createHmac, timingSafeEqual } from "node:crypto";

import { SALES_REPS } from "./sales-reps";

// 슬랙 #세일즈_신규-리드 ↔ 코어 세일즈 동기화의 순수 규칙(서버 호출 없음).
// - 리드 글(Zapier)에 담당자 이모지가 달리면 그 리드의 담당자를 맞춘다.
// - 영업 담당자가 스레드에 단 댓글은 그 리드의 메모에 이어 붙인다.

// 슬랙 서명 검사(https://api.slack.com/authentication/verifying-requests-from-slack): v0=HMAC_SHA256("v0:{timestamp}:{본문}"). 5분이 지난 요청은 거절한다.
export function verifySlackSignature(rawBody: string, timestamp: string | null, signature: string | null, secret: string, nowMs = Date.now()): boolean {
  if (!timestamp || !signature || !secret) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowMs / 1000 - ts) > 300) return false;
  const expected = `v0=${createHmac("sha256", secret).update(`v0:${timestamp}:${rawBody}`).digest("hex")}`;
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

// 이모지 이름 → 담당 영업. 코너는 팀이 쓰는 커스텀 이모지 이름이 길다. 다른 이모지는 무시한다(예: 흰색_확인_표시).
// 환경변수 SLACK_EMOJI_OWNERS(JSON, 예 {"kevin":"문상협(Kevin)"})로 추가·변경할 수 있다. 값은 영업 담당자 이름과 정확히 같아야 한다.
const DEFAULT_EMOJI_OWNERS: Record<string, string> = {
  "black-and-red-modern-finance-logo-2": "김세현(Connor)",
  ian: "이익재(Ian)",
  jay: "남진승(Jay)",
};

export function emojiOwners(envJson?: string): Record<string, string> {
  const out = { ...DEFAULT_EMOJI_OWNERS };
  if (envJson) {
    try {
      const extra = JSON.parse(envJson) as Record<string, unknown>;
      for (const [k, v] of Object.entries(extra)) if (typeof v === "string" && (SALES_REPS as readonly string[]).includes(v)) out[k.replace(/:/g, "")] = v;
    } catch {
      /* 잘못된 JSON이면 기본값만 쓴다 */
    }
  }
  return out;
}

// 슬랙 표시 이름("Connor Kim (김세현)")에서 영업 담당자를 찾는다: 영문 이름 단어 또는 한글 이름이 들어 있을 때.
export function repFromSlackName(name: string): string | null {
  const t = name.toLowerCase();
  for (const rep of SALES_REPS) {
    const en = rep.toLowerCase().replace(/^.*\(/, "").replace(/\)$/, "");
    const ko = rep.replace(/\(.*$/, "");
    if (new RegExp(`(^|[^a-z])${en}([^a-z]|$)`).test(t) || (ko && name.includes(ko))) return rep;
  }
  return null;
}

// Zapier 글의 "연락처 : 1035494421" → lead-01035494421 (Zapier가 앞자리 0을 잃어버려서 붙여 준다)
export function leadIdFromSlackText(text: string): string | null {
  const m = text.match(/연락처\s*:\s*([0-9\-\s]{8,16})/);
  if (!m) return null;
  let digits = m[1].replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 12) return null;
  if (!digits.startsWith("0")) digits = `0${digits}`;
  return `lead-${digits}`;
}

// 슬랙 글 문법(<@U123>, <https://a.com|라벨>, &amp;)을 읽을 수 있는 글자로 바꾼다.
export function plainSlackText(text: string): string {
  return text
    .replace(/<@([A-Z0-9]+)>/g, "@$1")
    .replace(/<![a-z]+(?:\^[^>|]*)?(?:\|([^>]*))?>/g, (_m, label) => (label ? `@${label}` : ""))
    .replace(/<(https?:\/\/[^>|]+)\|([^>]+)>/g, (_m, url: string, label: string) => {
      const bare = (v: string) => v.replace(/^https?:\/\//, "").replace(/\/$/, "").toLowerCase();
      return bare(url) === bare(label) ? label : `${label} (${url})`; // 라벨이 주소 그대로면 한 번만
    })
    .replace(/<(https?:\/\/[^>]+)>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s*\n+\s*/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

const kst = (ms: number) => new Date(ms + 9 * 3600 * 1000).toISOString();

// 메모에 붙일 줄. 슬랙 타임스탬프(초 단위 문자열)로 날짜를 만든다.
export const MEMO_LIMIT = 1000;
export function memoLine(rep: string, slackTs: string, text: string): string {
  const iso = kst(Number(slackTs) * 1000);
  const en = rep.replace(/^.*\(/, "").replace(/\)$/, "");
  return `[Slack ${iso.slice(5, 7)}.${iso.slice(8, 10)} ${en}] ${plainSlackText(text)}`;
}

// 같은 댓글을 두 번 붙이지 않는다(슬랙이 이벤트를 다시 보내는 경우). 줄 머리표 뒤의 본문이 이미 메모에 있으면 중복이다.
// 슬랙 API 글에는 글머리 기호(•)·줄바꿈이 있고 손으로 옮긴 메모에는 없을 수 있어서, 글자·숫자만 남겨 비교한다.
const core = (v: string) => v.replace(/[^\p{L}\p{N}]/gu, "");
export function alreadyInMemo(memo: string, line: string): boolean {
  const body = core(line.replace(/^\[Slack [^\]]*\]\s*/, ""));
  return body.length > 0 && core(memo).includes(body);
}

// 기존 메모 뒤에 줄을 붙인다. 1000자를 넘으면 null(붙이지 않고 알림만 보낸다).
export function appendMemo(memo: string, line: string): string | null {
  const next = memo.trim() ? `${memo.trim()}\n${line}` : line;
  return next.length <= MEMO_LIMIT ? next : null;
}
