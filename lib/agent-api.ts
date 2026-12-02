import { createHash, timingSafeEqual } from "node:crypto";

import { contractAmountOf, sheetStageOf } from "./lead-fields";
import type { Customer } from "./types";

// 외부 에이전트(예: 헤르메스 CORE)가 코어 세일즈 데이터를 "읽기만" 하는 창구의 규칙. 쓰기·연락처(전화·이메일)는 내보내지 않는다.

const sha = (s: string) => createHash("sha256").update(s).digest();

// Authorization: Bearer <AGENT_API_TOKEN>. 토큰이 설정되지 않았거나 16자 미만이면 항상 거절한다.
export function agentTokenOk(header: string | null, expected: string | undefined): boolean {
  const want = (expected ?? "").trim();
  if (want.length < 16 || !header) return false;
  const m = header.match(/^Bearer\s+(.+)$/i);
  if (!m) return false;
  return timingSafeEqual(sha(m[1].trim()), sha(want));
}

export const STAGE_LABEL: Record<string, string> = { lead: "리드", discovery: "상담", proposal: "제안", won: "계약" };

export type AgentLead = {
  id: string;
  company: string;
  owner: string; // 담당자(미배정 포함)
  stage: string; // 리드·상담·제안·계약
  sheetStage: string | null; // 시트 '단계' 칸의 세부 값(제안서 전달 등)
  closed: boolean; // 실패/종료
  services: string; // 서비스 구분
  channel: string | null; // 유입 경로(홈페이지·META 등)
  receivedAt: string; // 최초 문의 시각(ISO)
  lastActivityAt: string;
  nextAction: string | null;
  probability: string | null;
  contractAmount: number | null; // 원
  memo: string | null; // 메모(500자까지)
};

// 메모·다음 액션 같은 자유 글에 적힌 이메일·전화번호는 가린다.
export const redactContacts = (t: string) =>
  t
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g, "[이메일]")
    .replace(/(?<![\d])(?:\+?82[-\s]?)?0?\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}(?![\d])/g, "[전화]");

const CHANNELS = ["홈페이지", "META", "유선", "기타"];

// 리드 id 에는 전화번호 숫자가 들어 있어서(lead-0108…) 그대로 내보내지 않는다. 같은 리드는 항상 같은 값이 되는 짧은 해시를 쓴다.
export const opaqueId = (id: string) => `L${createHash("sha256").update(`agent:${id}`).digest("hex").slice(0, 10)}`;

export function toAgentLead(c: Customer, raw?: { memo?: string; nextAction?: string; probability?: string }): AgentLead {
  const amount = contractAmountOf(c.tags);
  return {
    id: opaqueId(c.id),
    company: c.company,
    owner: c.owner,
    stage: STAGE_LABEL[c.stage] ?? c.stage,
    sheetStage: sheetStageOf(c.tags) ?? null,
    closed: c.tags.includes("실패/종료"),
    services: c.category,
    channel: c.tags.find((t) => CHANNELS.includes(t)) ?? null,
    receivedAt: c.createdAt,
    lastActivityAt: c.lastActivityAt,
    nextAction: redactContacts((raw?.nextAction ?? "").trim()) || null,
    probability: (raw?.probability ?? "").trim() || null,
    contractAmount: amount > 0 ? amount : null,
    memo: redactContacts((raw?.memo ?? "").trim()).slice(0, 500) || null,
  };
}

export type LeadFilter = { owner?: string; stage?: string; q?: string; since?: string; closed?: "yes" | "no" | "all" };

// stage: 리드·상담·제안·계약 또는 lead·discovery·proposal·won. owner: 이름 일부(예: Connor, 김세현, 미배정). since: YYYY-MM-DD(최초 문의일 이후)
export function filterLeads(list: AgentLead[], f: LeadFilter): AgentLead[] {
  const stageWanted = f.stage
    ? ({ lead: "리드", discovery: "상담", proposal: "제안", won: "계약" } as Record<string, string>)[f.stage.toLowerCase()] ?? f.stage
    : undefined;
  const owner = f.owner?.trim().toLowerCase();
  const q = f.q?.replace(/\s+/g, "").toLowerCase();
  const since = f.since && /^\d{4}-\d{2}-\d{2}$/.test(f.since) ? f.since : undefined;
  return list.filter((l) => {
    if (stageWanted && l.stage !== stageWanted) return false;
    if (owner && !l.owner.toLowerCase().includes(owner)) return false;
    if (q && !l.company.replace(/\s+/g, "").toLowerCase().includes(q)) return false;
    if (since && l.receivedAt.slice(0, 10) < since) return false;
    if (f.closed === "yes" && !l.closed) return false;
    if ((f.closed ?? "no") === "no" && l.closed) return false;
    return true;
  });
}

export type Summary = {
  total: number;
  closed: number;
  byStage: Record<string, number>;
  byOwner: Record<string, { total: number; won: number; contractAmount: number }>;
  contract: { count: number; amount: number };
  unassigned: number;
};

export function summarize(list: AgentLead[]): Summary {
  const out: Summary = { total: 0, closed: 0, byStage: { 리드: 0, 상담: 0, 제안: 0, 계약: 0 }, byOwner: {}, contract: { count: 0, amount: 0 }, unassigned: 0 };
  for (const l of list) {
    if (l.closed) {
      out.closed++;
      continue;
    }
    out.total++;
    out.byStage[l.stage] = (out.byStage[l.stage] ?? 0) + 1;
    const o = (out.byOwner[l.owner] ??= { total: 0, won: 0, contractAmount: 0 });
    o.total++;
    if (l.owner === "미배정") out.unassigned++;
    if (l.stage === "계약") {
      o.won++;
      o.contractAmount += l.contractAmount ?? 0;
      out.contract.count++;
      out.contract.amount += l.contractAmount ?? 0;
    }
  }
  return out;
}
