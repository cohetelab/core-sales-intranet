import { typedNoteLine } from "./lead-fields";
import { PROPOSAL_REMOVE_TYPE, PROPOSAL_TYPE, parseHistory } from "./lead-history";

// 리드의 제안서: 구글 드라이브·노션 같은 곳에 있는 제안서의 **링크**를 고객에 붙여 둔다. 파일은 올리지 않는다(단가가 들어 있어서 보관과 권한은 원래 있던 곳에서 관리).
// 시트에 새 칸을 만들지 않고, 상담 내용 칸에 유형이 붙은 줄로 쌓는다(상담 히스토리와 같은 방식).
//   추가: "[11.20 16:30 Ian] (제안서) 1차 견적서 | https://docs.google.com/…"   (이름은 선택이라 없으면 링크만)
//   삭제: "[11.21 09:10 Ian] (제안서삭제) https://docs.google.com/…"            (줄을 지우지 않고 삭제 표시를 쌓는다 → 누가 언제 지웠는지 남는다)
// 이 줄들은 사람이 연락한 기록이 아니라서 컨택 차수·응답 속도·첫 컨택 판정에서 빠진다(lead-history의 AUTO_TYPES).

export const MAX_URL_LENGTH = 500;
export const MAX_LABEL_LENGTH = 40;
export const MAX_LINKS = 30;

export type ProposalLink = {
  url: string;
  label: string; // 이름(없으면 빈 값)
  author: string;
  month: string;
  day: string;
  time: string;
};

export type UrlCheck = { ok: true; url: string } | { ok: false; error: string };

// 링크 검사: http(s)만, 공백·로그인 정보(user:pass@) 없이, 500자 이하. 주소창에서 복사하다 scheme이 빠진 "docs.google.com/…"은 https를 붙여 준다.
export function checkProposalUrl(input: string): UrlCheck {
  let t = input.trim();
  if (!t) return { ok: false, error: "링크를 입력해 주세요" };
  if (/\s/.test(t)) return { ok: false, error: "링크에 공백이 들어 있습니다" };
  if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) {
    if (!/^[\w-]+(\.[\w-]+)+(\/|$|\?|#)/.test(t)) return { ok: false, error: "https:// 로 시작하는 링크를 입력해 주세요" };
    t = `https://${t}`;
  }
  let u: URL;
  try {
    u = new URL(t);
  } catch {
    return { ok: false, error: "링크 형식이 올바르지 않습니다" };
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return { ok: false, error: "http 또는 https 링크만 저장할 수 있습니다" };
  if (u.username || u.password) return { ok: false, error: "로그인 정보가 들어 있는 링크는 저장할 수 없습니다" };
  const url = u.toString();
  if (url.length > MAX_URL_LENGTH) return { ok: false, error: `링크가 너무 깁니다(${MAX_URL_LENGTH}자 이하)` };
  return { ok: true, url };
}

// 이름: 앞뒤 공백 제거, 줄바꿈·연속 공백은 하나로, 구분 기호(|)는 빼고 저장한다. 빈 값 허용.
export function cleanProposalLabel(input: string): { ok: true; label: string } | { ok: false; error: string } {
  const label = input.replace(/[|\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
  if (label.length > MAX_LABEL_LENGTH) return { ok: false, error: `이름은 ${MAX_LABEL_LENGTH}자 이하로 입력해 주세요` };
  return { ok: true, label };
}

export const proposalAddLine = (user: string, url: string, label: string, now = Date.now()) =>
  typedNoteLine(user, label ? `${label} | ${url}` : url, PROPOSAL_TYPE, now);
export const proposalRemoveLine = (user: string, url: string, now = Date.now()) => typedNoteLine(user, url, PROPOSAL_REMOVE_TYPE, now);

// 상담 내용에서 지금 살아 있는 제안서 링크(저장한 순서). 삭제 표시가 있는 링크는 빼고, 같은 링크를 다시 저장하면 새 이름·시각으로 바뀐다.
export function parseProposals(consult: string | undefined): ProposalLink[] {
  const live = new Map<string, ProposalLink>();
  for (const e of parseHistory(consult).entries) {
    if (e.type === PROPOSAL_TYPE) {
      const i = e.text.lastIndexOf(" | ");
      const rawUrl = i >= 0 ? e.text.slice(i + 3) : e.text;
      const check = checkProposalUrl(rawUrl);
      if (!check.ok) continue; // 시트에서 손으로 고쳐 깨진 줄은 무시
      live.delete(check.url); // 다시 저장한 링크는 맨 뒤로
      live.set(check.url, { url: check.url, label: i >= 0 ? e.text.slice(0, i).trim() : "", author: e.author, month: e.month, day: e.day, time: e.time });
    } else if (e.type === PROPOSAL_REMOVE_TYPE) {
      const check = checkProposalUrl(e.text);
      if (check.ok) live.delete(check.url);
    }
  }
  return [...live.values()];
}

// 목록에 보여 줄 이름: 이름이 있으면 그것, 없으면 사이트 주소(docs.google.com 등)
export function proposalTitle(p: ProposalLink): string {
  if (p.label) return p.label;
  try {
    return new URL(p.url).hostname.replace(/^www\./, "");
  } catch {
    return p.url;
  }
}
