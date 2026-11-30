const { load } = require("../support/run.cjs");
const p = load("lead-proposal");
const h = load("lead-history");
const resp = load("lead-response");
let fail = 0;
const ok = (n, c, x = "") => { console.log(`${c ? "✓" : "✗"} ${n}${x ? "  " + x : ""}`); if (!c) fail++; };

// 링크 검사
const good = (s) => { const r = p.checkProposalUrl(s); return r.ok ? r.url : null; };
ok("https 링크는 통과", good("https://docs.google.com/document/d/abc/edit") === "https://docs.google.com/document/d/abc/edit");
ok("http도 통과 · 앞뒤 공백은 제거", good("  http://example.com/a?b=1#c  ") === "http://example.com/a?b=1#c");
ok("scheme이 빠진 주소는 https를 붙임", good("docs.google.com/document/d/abc") === "https://docs.google.com/document/d/abc" && good("notion.so/abc-123") === "https://notion.so/abc-123");
const bad = (s) => { const r = p.checkProposalUrl(s); return r.ok ? null : r.error; };
ok("빈 값 거절", bad("") !== null && bad("   ") !== null);
ok("javascript: · data: · file: · ftp: 는 거절(링크로 열 수 없게)", ["javascript:alert(1)", "data:text/html,<b>x</b>", "file:///C:/a.pdf", "ftp://example.com/a"].every((s) => bad(s) !== null), ["javascript:alert(1)", "data:text/html,x", "file:///a", "ftp://a.com"].map((s) => bad(s)).join(" | "));
ok("로그인 정보가 들어 있는 링크 거절(https://user:pass@…)", bad("https://user:pass@example.com/a") !== null && bad("https://user@example.com/a") !== null);
ok("공백이 들어 있거나 주소가 아닌 글자는 거절", bad("https://exa mple.com") !== null && bad("제안서 파일") !== null && bad("abc") !== null);
ok("500자를 넘으면 거절", bad("https://example.com/" + "a".repeat(500)) !== null && good("https://example.com/" + "a".repeat(400)) !== null);
ok("이름: 구분 기호(|)·줄바꿈 제거 · 공백 정리 · 빈 값 허용", p.cleanProposalLabel("  1차 | 견적서\n최종 ").label === "1차 견적서 최종" && p.cleanProposalLabel("").label === "");
ok("이름 40자 초과는 거절", p.cleanProposalLabel("가".repeat(41)).ok === false && p.cleanProposalLabel("가".repeat(40)).ok === true);

// 줄 만들기 · 읽기
const T = Date.parse("2026-11-20T07:30:00Z"); // KST 16:30
const add = p.proposalAddLine("이익재(Ian)", "https://docs.google.com/d/1", "1차 견적서", T);
ok("추가 줄 형식", add === "[11.20 16:30 Ian] (제안서) 1차 견적서 | https://docs.google.com/d/1", add);
ok("이름이 없으면 링크만", p.proposalAddLine("이익재(Ian)", "https://a.com/x", "", T) === "[11.20 16:30 Ian] (제안서) https://a.com/x");
ok("삭제 줄 형식", p.proposalRemoveLine("김세현(Connor)", "https://docs.google.com/d/1", T) === "[11.20 16:30 Connor] (제안서삭제) https://docs.google.com/d/1");

const consult = [
  "[11.06 14:30 Ian] (전화) 통화",
  p.proposalAddLine("이익재(Ian)", "https://docs.google.com/d/1", "1차 견적서", T),
  p.proposalAddLine("김세현(Connor)", "https://notion.so/p2", "", T + 60_000),
  "[11.21 09:00 Ian] (이메일) 제안서 발송",
].join("\n");
let list = p.parseProposals(consult);
ok("살아 있는 링크 2개를 저장한 순서대로", list.length === 2 && list[0].url === "https://docs.google.com/d/1" && list[1].url === "https://notion.so/p2", JSON.stringify(list.map((x) => x.url)));
ok("이름·작성자·시각", list[0].label === "1차 견적서" && list[0].author === "Ian" && list[0].month === "11" && list[0].day === "20" && list[0].time === "16:30" && list[1].label === "");
ok("이름이 없으면 사이트 주소를 제목으로", p.proposalTitle(list[0]) === "1차 견적서" && p.proposalTitle(list[1]) === "notion.so");

// 삭제
const removed = consult + "\n" + p.proposalRemoveLine("이익재(Ian)", "https://docs.google.com/d/1", T + 120_000);
list = p.parseProposals(removed);
ok("삭제 표시가 있는 링크는 빠짐", list.length === 1 && list[0].url === "https://notion.so/p2");
const readd = removed + "\n" + p.proposalAddLine("이익재(Ian)", "https://docs.google.com/d/1", "수정본", T + 180_000);
list = p.parseProposals(readd);
ok("삭제한 링크를 다시 저장하면 새 이름으로 살아나고 맨 뒤로", list.length === 2 && list[1].url === "https://docs.google.com/d/1" && list[1].label === "수정본");
const renamed = consult + "\n" + p.proposalAddLine("이익재(Ian)", "https://notion.so/p2", "최종", T + 240_000);
list = p.parseProposals(renamed);
ok("같은 링크를 다시 저장하면 중복 없이 이름만 바뀜", list.length === 2 && list.filter((x) => x.url === "https://notion.so/p2").length === 1 && list.find((x) => x.url === "https://notion.so/p2").label === "최종");

// 깨진 줄 · 빈 입력
ok("손으로 고쳐 깨진 줄은 무시(링크가 아닌 값)", p.parseProposals("[11.20 16:30 Ian] (제안서) 링크 아님\n[11.20 16:31 Ian] (제안서) javascript:alert(1)").length === 0);
ok("상담 내용이 비었거나 undefined여도 빈 목록", p.parseProposals("").length === 0 && p.parseProposals(undefined).length === 0);
ok("제안서와 무관한 줄은 영향 없음", p.parseProposals("[11.06 14:30 Ian] (메모) 제안서 https://x.com 보냄").length === 0);

// 히스토리 · 컨택 판정에서 제외
const hist = h.parseHistory(consult);
ok("제안서 줄은 자동 줄(auto)로 읽혀 컨택 차수에 안 들어감: 전화 1차 · 제안서 · 제안서 · 이메일 2차", hist.entries.map((e) => `${e.type}:${e.n}`).join() === "전화:1,제안서:0,제안서:0,이메일:2", hist.entries.map((e) => `${e.type}:${e.n}`).join());
ok("삭제 줄도 auto", h.parseHistory(removed).entries.filter((e) => e.type === "제안서삭제").every((e) => e.auto === true && e.n === 0));
ok("고를 수 있는 유형에는 제안서가 없음", !h.HISTORY_TYPES.includes("제안서") && h.AUTO_TYPES.includes("제안서") && h.AUTO_TYPES.includes("제안서삭제") && h.AUTO_TYPES.includes("단계"));
const NOW = Date.parse("2026-11-23T03:00:00Z");
const cust = (detail) => ({ createdAt: "2026-11-20T00:00:00.000Z", activities: [{ type: "note", summary: "1차 상담 내용", detail }] });
ok("응답 속도: 제안서 줄만 있으면 아직 컨택 기록 없음", resp.firstResponseMs(cust(add), NOW) === null);
ok("응답 속도: 제안서 줄이 먼저여도 연락 기록 시각을 씀(11.20 18:30 → 문의 09:00 + 9.5시간)", resp.firstResponseMs(cust(`${add}\n[11.20 18:30 Ian] (전화) 통화`), NOW) === 9.5 * 3_600_000);
ok("첫 컨택 완료 버튼: 제안서·삭제 줄만 있으면 계속 보임", resp.hasStampedNote(add) === false && resp.hasStampedNote(p.proposalRemoveLine("이익재(Ian)", "https://a.com/x", T)) === false && resp.hasStampedNote(`${add}\n[11.20 18:30 Ian] (메모) x`) === true);

console.log(fail ? `FAIL ${fail}` : "ALL PASS");
process.exit(fail ? 1 : 0);
