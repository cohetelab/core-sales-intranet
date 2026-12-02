const { load } = require("../support/run.cjs");
const w = load("agent-write");
let fail = 0;
const ok = (n, c, x = "") => { console.log(`${c ? "✓" : "✗"} ${n}${x ? "  " + x : ""}`); if (!c) fail++; };
const ID = "Labcdef0123";
const P = (o) => w.parseAgentAction({ id: ID, requestedBy: "연희", ...o });

ok("배정: 영업 담당자·미배정만 허용", P({ action: "assign", owner: "김세현(Connor)" }).ok && P({ action: "assign", owner: "미배정" }).ok && !P({ action: "assign", owner: "아무개" }).ok && !P({ action: "assign", owner: "Connor" }).ok);
ok("단계: 시트 세부 단계만 · 성사·계약은 거절(won_not_allowed)", P({ action: "stage", stage: "견적서 전달" }).ok && P({ action: "stage", stage: "성사" }).error === "won_not_allowed" && P({ action: "stage", stage: "계약" }).error === "won_not_allowed" && P({ action: "stage", stage: "실패/종료" }).ok === false && P({ action: "stage", stage: "이상한값" }).error === "bad_stage");
ok("메모: 비어 있거나 300자 초과는 거절 · 줄바꿈은 공백으로", P({ action: "memo", text: "  " }).error === "empty_text" && P({ action: "memo", text: "가".repeat(301) }).error === "text_too_long" && P({ action: "memo", text: "a\nb\r\n c" }).value.text === "a b c");
ok("id 형식·요청자·동작이 틀리면 거절", P({ action: "memo", text: "x", id: "lead-0101" }).error === "bad_id" && w.parseAgentAction({ action: "memo", id: ID, text: "x" }).error === "requested_by_required" && P({ action: "delete" }).error === "bad_action");
ok("요청자 이름은 20자로 자름", P({ action: "memo", text: "x", requestedBy: "가".repeat(40) }).value.requestedBy.length === 20);

const A = P({ action: "assign", owner: "이익재(Ian)" }).value;
const S = "write-secret-0123456789";
const now = Date.now();
const c = w.signConfirm(A, S, now);
ok("확인 코드: 같은 내용이면 통과", w.verifyConfirm(A, c, S, now + 1000) === true);
ok("내용이 바뀌면 무효(담당자·id·요청자·동작)", [{ ...A, owner: "김세현(Connor)" }, { ...A, id: "Lffffffffff" }, { ...A, requestedBy: "다른이" }, { ...A, action: "memo" }].every((x) => w.verifyConfirm(x, c, S, now + 1000) === false));
ok("10분이 지나면 만료 · 다른 비밀로는 무효", w.verifyConfirm(A, c, S, now + 11 * 60 * 1000) === false && w.verifyConfirm(A, c, "other-secret-0123456789", now + 1000) === false);
ok("깨진 코드·빈 코드·숫자 코드는 무효", ["", "abc", "123.456", undefined, null, 5].every((t) => w.verifyConfirm(A, t, S, now) === false));
const m = w.agentMemoLine("연희", "견적 발송 완료", Date.parse("2026-12-02T03:00:00Z"));
ok("메모 줄: [CORE MM.DD 요청자] 내용", m === "[CORE 12.02 연희] 견적 발송 완료", m);

console.log(fail ? `FAIL ${fail}` : "ALL PASS");
process.exit(fail ? 1 : 0);
