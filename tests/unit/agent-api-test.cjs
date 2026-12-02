const { load } = require("../support/run.cjs");
const a = load("agent-api");
let fail = 0;
const ok = (n, c, x = "") => { console.log(`${c ? "✓" : "✗"} ${n}${x ? "  " + x : ""}`); if (!c) fail++; };

const TOKEN = "agent-token-0123456789";
ok("올바른 Bearer 토큰 통과", a.agentTokenOk(`Bearer ${TOKEN}`, TOKEN) === true && a.agentTokenOk(`bearer ${TOKEN}`, TOKEN) === true);
ok("틀린 토큰·헤더 없음·형식 오류는 거절", a.agentTokenOk("Bearer nope", TOKEN) === false && a.agentTokenOk(null, TOKEN) === false && a.agentTokenOk(TOKEN, TOKEN) === false && a.agentTokenOk("Basic abc", TOKEN) === false);
ok("서버 토큰이 없거나 16자 미만이면 항상 거절", a.agentTokenOk("Bearer short", "short") === false && a.agentTokenOk("Bearer x", undefined) === false && a.agentTokenOk("Bearer ", "") === false);

const cust = (o) => ({ id: "lead-01011112222", company: "테스트 상사", category: "숏폼 · 인플루언서", website: "-", stage: "proposal", dealValueMonthly: 0, source: "inbound", owner: "김세현(Connor)", manager: "-", email: "secret@mail.com", phone: "010-1111-2222", createdAt: "2026-11-20T01:00:00.000Z", lastActivityAt: "2026-11-21T01:00:00.000Z", nextStep: "견적 보내기", contacts: [], activities: [], tags: ["문의DB", "홈페이지", "시트단계 견적서 전달", "계약금액 ₩3,300,000"], operationStatus: "not_started", ...o });
const lead = a.toAgentLead(cust({}), { memo: "메모 내용", nextAction: "견적 보내기", probability: "60%" });
ok("에이전트용 리드: 단계·세부 단계·금액·채널·메모", lead.stage === "제안" && lead.sheetStage === "견적서 전달" && lead.contractAmount === 3300000 && lead.channel === "홈페이지" && lead.memo === "메모 내용" && lead.probability === "60%");
ok("id 에도 전화번호가 없음(해시 id) · 같은 리드는 같은 id", !lead.id.includes("1011112222") && /^L[0-9a-f]{10}$/.test(lead.id) && lead.id === a.opaqueId("lead-01011112222"));
ok("전화번호·이메일은 내보내지 않음", !JSON.stringify(lead).includes("010-1111") && !JSON.stringify(lead).includes("secret@mail.com") && !("phone" in lead) && !("email" in lead));
ok("메모는 500자까지만", a.toAgentLead(cust({}), { memo: "가".repeat(900) }).memo.length === 500);
const red = a.toAgentLead(cust({}), { memo: "연락처 010-1234-5678 / 02-123-4567 / maroni5170@naver.com 로 회신, 예산 3300000원, 12월 4일", nextAction: "070 4820 4443 로 전화" });
ok("메모·다음 액션 속 이메일·전화번호는 가림(금액·날짜는 유지)", !/maroni|1234-5678|123-4567|4820/.test(JSON.stringify(red)) && red.memo.includes("[이메일]") && red.memo.includes("[전화]") && red.memo.includes("3300000원") && red.memo.includes("12월 4일") && red.nextAction.includes("[전화]"), red.memo);
ok("종료 표시", a.toAgentLead(cust({ tags: ["실패/종료"] })).closed === true);

const L = [
  lead,
  a.toAgentLead(cust({ id: "lead-2", company: "노바 컴퍼니", owner: "이익재(Ian)", stage: "won", tags: ["계약금액 ₩1,000,000"], createdAt: "2026-11-10T00:00:00.000Z" })),
  a.toAgentLead(cust({ id: "lead-3", company: "하루 바른", owner: "미배정", stage: "lead", tags: [], createdAt: "2026-11-30T00:00:00.000Z" })),
  a.toAgentLead(cust({ id: "lead-4", company: "종료상사", owner: "김세현(Connor)", stage: "discovery", tags: ["실패/종료"] })),
];
const names = (f) => a.filterLeads(L, f).map((l) => l.company).join(",");
ok("기본은 종료 제외", names({}) === "테스트 상사,노바 컴퍼니,하루 바른");
ok("담당자 이름 일부로 검색(대소문자 무시)", names({ owner: "connor" }) === "테스트 상사" && names({ owner: "미배정" }) === "하루 바른");
ok("단계: 한글·영문 모두", names({ stage: "계약" }) === "노바 컴퍼니" && names({ stage: "won" }) === "노바 컴퍼니" && names({ stage: "lead" }) === "하루 바른");
ok("상호 검색은 공백 무시", names({ q: "하루바른" }) === "하루 바른" && names({ q: "노바" }) === "노바 컴퍼니");
ok("since: 최초 문의일 이후", names({ since: "2026-11-25" }) === "하루 바른" && names({ since: "bad" }) === "테스트 상사,노바 컴퍼니,하루 바른");
ok("closed=yes 는 종료만 · all 은 전부", names({ closed: "yes" }) === "종료상사" && a.filterLeads(L, { closed: "all" }).length === 4);

const s = a.summarize(L);
ok("요약: 종료 제외 건수·단계·담당자·계약", s.total === 3 && s.closed === 1 && s.byStage["제안"] === 1 && s.byStage["계약"] === 1 && s.unassigned === 1 && s.contract.count === 1 && s.contract.amount === 1000000 && s.byOwner["이익재(Ian)"].contractAmount === 1000000, JSON.stringify(s));

console.log(fail ? `FAIL ${fail}` : "ALL PASS");
process.exit(fail ? 1 : 0);
