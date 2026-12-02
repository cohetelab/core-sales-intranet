// 에이전트(CORE) 쓰기 창구: 미리보기 → 확인 코드 → 실행 (배정·메모·단계), 거절 규칙
const BASE = "http://localhost:3010", FAKE = "http://127.0.0.1:4020", READ = "agent-test-token-123456", WRITE = "agent-write-token-123456";
let fail = 0;
const ok = (name, cond, extra = "") => { console.log(`${cond ? "✓" : "✗"} ${name}${extra ? "  " + extra : ""}`); if (!cond) fail++; };
const admin = (op, body = {}) => fetch(`${FAKE}/admin/${op}`, { method: "POST", body: JSON.stringify(body) }).then((r) => r.json());
const act = (body, token = WRITE) => fetch(`${BASE}/api/agent/actions`, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
const lead = async (q) => (await (await fetch(`${BASE}/api/agent/leads?q=${encodeURIComponent(q)}&closed=all`, { headers: { authorization: `Bearer ${READ}` } })).json()).leads[0];
const row = async (name) => (await admin("dump")).rows.filter((r) => r[1] === name).slice(-1)[0];

(async () => {
  await admin("append", { cells: { 0: "2026-11-07 09:00", 1: "쓰기검증A", 2: "010-8800-0001", 5: "영상 제작", 6: "홈페이지" } });
  const a = await lead("쓰기검증A");
  ok("조회 API에서 리드 id 를 얻음", a && /^L[0-9a-f]{10}$/.test(a.id) && a.owner === "미배정", JSON.stringify(a).slice(0, 80));
  const base = { id: a.id, requestedBy: "연희" };

  ok("토큰 없음·읽기 토큰·틀린 토큰은 401", (await act({ ...base, action: "assign", owner: "김세현(Connor)" }, null)).status === 401 && (await act({ ...base, action: "assign", owner: "김세현(Connor)" }, READ)).status === 401 && (await act({ ...base, action: "assign", owner: "김세현(Connor)" }, "wrong-token-000000000000")).status === 401);

  const p1 = await (await act({ ...base, action: "assign", owner: "김세현(Connor)" })).json();
  ok("미리보기: executed=false · 현재→변경 문구 · 확인 코드", p1.executed === false && /미배정 → 김세현\(Connor\)/.test(p1.preview) && typeof p1.confirm === "string", p1.preview);
  ok("미리보기만으로는 시트가 바뀌지 않음", ((await row("쓰기검증A"))[10] || "") === "");
  const bad = await act({ ...base, action: "assign", owner: "이익재(Ian)", confirm: p1.confirm });
  ok("다른 내용에 이전 확인 코드를 쓰면 400", bad.status === 400 && (await bad.json()).error === "bad_or_expired_confirm");
  const forged = await act({ ...base, action: "assign", owner: "김세현(Connor)", confirm: "9999999999999.abc" });
  ok("위조한 확인 코드는 400", forged.status === 400);
  const done = await (await act({ ...base, action: "assign", owner: "김세현(Connor)", confirm: p1.confirm })).json();
  ok("확인 코드와 함께 다시 보내면 실행", done.executed === true && done.changed === true, JSON.stringify(done).slice(0, 100));
  ok("시트 담당자 칸이 김세현(Connor)로 바뀜", (await row("쓰기검증A"))[10] === "김세현(Connor)");

  const m1 = await (await act({ ...base, action: "memo", text: "견적서 발송, 답변 대기 중" })).json();
  ok("메모 미리보기에 줄 형식이 보임", /\[CORE \d\d\.\d\d 연희\] 견적서 발송, 답변 대기 중/.test(m1.preview), m1.preview);
  const m2 = await (await act({ ...base, action: "memo", text: "견적서 발송, 답변 대기 중", confirm: m1.confirm })).json();
  ok("메모 실행", m2.executed === true && m2.changed === true);
  const memoNow = (await row("쓰기검증A"))[17] || "";
  ok("시트 메모 칸에 [CORE …] 줄이 있음", /^\[CORE \d\d\.\d\d 연희\] 견적서 발송, 답변 대기 중$/.test(memoNow), memoNow);
  const m3p = await (await act({ ...base, action: "memo", text: "견적서 발송, 답변 대기 중" })).json();
  const m3 = await (await act({ ...base, action: "memo", text: "견적서 발송, 답변 대기 중", confirm: m3p.confirm })).json();
  ok("같은 메모를 또 보내면 추가하지 않음(중복 방지)", m3.executed === true && m3.changed === false && ((await row("쓰기검증A"))[17] || "").split("\n").length === 1);

  const s1 = await (await act({ ...base, action: "stage", stage: "견적서 전달" })).json();
  const s2 = await (await act({ ...base, action: "stage", stage: "견적서 전달", confirm: s1.confirm })).json();
  ok("단계 실행 → 시트 단계 칸 '견적서 전달'", s2.executed === true && (await row("쓰기검증A"))[4] === "견적서 전달", (await row("쓰기검증A"))[4]);
  const won = await act({ ...base, action: "stage", stage: "성사" });
  ok("성사·계약으로는 못 바꿈(400 won_not_allowed)", won.status === 400 && (await won.json()).error === "won_not_allowed");

  const miss = await act({ id: "L0000000000", requestedBy: "연희", action: "memo", text: "x" });
  ok("없는 리드는 404", miss.status === 404);
  ok("요청자 없음 400 · 알 수 없는 동작 400 · 담당자 이름 오류 400", (await act({ id: a.id, action: "memo", text: "x" })).status === 400 && (await act({ ...base, action: "delete" })).status === 400 && (await act({ ...base, action: "assign", owner: "Connor" })).status === 400);
  const bulk = await act({ ...base, action: "assign", owner: "김세현(Connor)", ids: [a.id, a.id] });
  ok("여러 건 일괄 변경은 받지 않음(ids 무시 · 1건만 미리보기)", bulk.status === 200 && (await bulk.json()).executed === false);
  console.log(fail ? `FAIL ${fail}` : "ALL PASS");
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
