// 에이전트용 읽기 전용 API: 토큰 인증 · 필터 · 연락처 미노출 · 쓰기 불가
const BASE = "http://localhost:3010", FAKE = "http://127.0.0.1:4020", TOKEN = "agent-test-token-123456";
let fail = 0;
const ok = (name, cond, extra = "") => { console.log(`${cond ? "✓" : "✗"} ${name}${extra ? "  " + extra : ""}`); if (!cond) fail++; };
const admin = (op, body = {}) => fetch(`${FAKE}/admin/${op}`, { method: "POST", body: JSON.stringify(body) }).then((r) => r.json());
const get = (path, token = TOKEN) => fetch(`${BASE}${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });

(async () => {
  await admin("append", { cells: { 0: "2026-11-05 09:00", 1: "에이전트검증A", 2: "010-8700-0001", 3: "agent-a@secret.com", 4: "제안서 전달", 5: "영상 제작", 6: "META", 10: "김세현(Connor)", 16: "₩2,000,000", 17: "에이전트 메모" } });
  await admin("append", { cells: { 0: "2026-11-06 09:00", 1: "에이전트검증B", 2: "010-8700-0002", 3: "agent-b@secret.com", 5: "영상 제작", 6: "홈페이지" } });

  ok("토큰 없이 호출하면 401", (await get("/api/agent/leads", null)).status === 401);
  ok("틀린 토큰은 401", (await get("/api/agent/leads", "wrong-token-000000000000")).status === 401);
  ok("요약도 토큰 없이는 401", (await get("/api/agent/summary", null)).status === 401);

  const r = await get("/api/agent/leads?q=에이전트검증&limit=10");
  const j = await r.json();
  ok("올바른 토큰이면 200 · 2건", r.status === 200 && j.matched === 2 && j.leads.length === 2, `${r.status} matched=${j.matched}`);
  const a = (j.leads || []).find((l) => l.company === "에이전트검증A") || {};
  ok("A: 담당 Connor · 단계 제안 · 세부 단계 '제안서 전달' · 채널 META", a.owner === "김세현(Connor)" && a.stage === "제안" && a.sheetStage === "제안서 전달" && a.channel === "META", JSON.stringify(a).slice(0, 200));
  ok("A: 계약 금액 2,000,000원 · 메모", a.contractAmount === 2000000 && a.memo === "에이전트 메모");
  const raw = JSON.stringify(j);
  ok("전화번호·이메일은 응답 어디에도 없음", !/010-8700|agent-a@secret|agent-b@secret|8700000/.test(raw));
  const b = (j.leads || []).find((l) => l.company === "에이전트검증B") || {};
  ok("B: 미배정 · 리드 단계", b.owner === "미배정" && b.stage === "리드");
  const only = await (await get("/api/agent/leads?q=에이전트검증&owner=Connor")).json();
  ok("담당자 필터(Connor)로 1건", only.matched === 1 && only.leads[0].company === "에이전트검증A");
  const lim = await (await get("/api/agent/leads?q=에이전트검증&limit=1")).json();
  ok("limit=1 이면 1건만 돌려주고 matched 는 전체 수", lim.returned === 1 && lim.leads.length === 1 && lim.matched === 2);
  const sum = await (await get("/api/agent/summary")).json();
  ok("요약: 총 건수·단계·계약 금액 필드가 있음", typeof sum.total === "number" && sum.byStage && typeof sum.contract.amount === "number" && sum.byOwner["김세현(Connor)"].total >= 1, Object.keys(sum).join(","));
  const post = await fetch(`${BASE}/api/agent/leads`, { method: "POST", headers: { authorization: `Bearer ${TOKEN}` } });
  ok("읽기 전용: POST 는 허용되지 않음(405)", post.status === 405, String(post.status));
  console.log(fail ? `FAIL ${fail}` : "ALL PASS");
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
