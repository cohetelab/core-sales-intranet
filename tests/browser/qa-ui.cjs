// QA 화면 '제출': 적은 의견이 이름과 함께 팀 슬랙으로 간다(연결 안 됐으면 안내).
const { chromium } = require("../support/pw.cjs");
const BASE = "http://localhost:3010", SLACK = "http://127.0.0.1:4030";
const MODE = process.argv[2] || "configured";
let fail = 0;
const ok = (name, cond, extra = "") => { console.log(`${cond ? "✓" : "✗"} ${name}${extra ? "  " + extra : ""}`); if (!cond) fail++; };
const slack = (p, body) => fetch(`${SLACK}${p}`, body ? { method: "POST", body: JSON.stringify(body) } : {}).then((r) => r.json().catch(() => null));

(async () => {
  await slack("/_reset", {});
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1300, height: 1600 } });
  const p = await ctx.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(String(e).slice(0, 200)));
  await p.goto(`${BASE}/qa`, { waitUntil: "networkidle" });
  const submit = p.getByRole("button", { name: "제출" });
  ok("내용이 비어 있으면 제출 버튼이 잠김", await submit.isDisabled());
  await p.getByLabel("발견한 문제·재현 방법").fill("종료 항목 추가 요청 <!channel> & 확인");
  ok("내용을 적으면 제출 가능", await submit.isEnabled());
  await p.getByRole("checkbox", { name: /메뉴 이동/ }).check();

  // 이름 없이(로그인도 안 한 상태) → 안내
  await submit.click();
  await p.getByRole("alert").filter({ hasText: MODE === "configured" ? "이름을 적어 주세요" : "슬랙 연결이 아직" }).waitFor({ timeout: 10000 }).then(() => ok(MODE === "configured" ? "이름이 없으면 '이름을 적어 주세요'" : "연결이 없으면 먼저 연결 안내", true)).catch(() => ok("이름 없는 제출 안내", false));
  ok("이름이 없을 때는 슬랙에 아무것도 가지 않음", (await slack("/_posts")).length === 0);

  await p.getByLabel("작성자").fill("테스트팀원");
  await submit.click();
  if (MODE === "configured") {
    ok("제출하면 '팀 슬랙으로 전달했습니다'", await p.getByRole("status").filter({ hasText: "팀 슬랙으로 전달했습니다" }).waitFor({ timeout: 10000 }).then(() => true).catch(() => false));
    const posts = await slack("/_posts");
    ok("슬랙에 1건", posts.length === 1, posts.length + "건");
    const text = posts[0] ? JSON.parse(posts[0].body).text : "";
    ok("글에 작성자·내용·점검 항목이 있음", text.includes("테스트팀원") && text.includes("종료 항목 추가 요청") && text.includes("메뉴 이동"), text.replace(/\n/g, " / "));
    ok("<!channel> 같은 슬랙 특수 문법은 이스케이프됨", text.includes("&lt;!channel&gt; &amp; 확인") && !text.includes("<!channel>"));
    ok("보낸 뒤 입력칸이 비워짐", (await p.getByLabel("발견한 문제·재현 방법").inputValue()) === "");
    // 직접 호출 보안: 같은 출처가 아니면 거부, 너무 긴 글·빈 글 거부
    const noOrigin = await fetch(`${BASE}/api/leads/feedback`, { method: "POST", body: JSON.stringify({ name: "x", note: "y" }) });
    ok("출처 없는 직접 요청은 403", noOrigin.status === 403, String(noOrigin.status));
    const long = await fetch(`${BASE}/api/leads/feedback`, { method: "POST", headers: { origin: BASE }, body: JSON.stringify({ name: "x", note: "가".repeat(2001) }) });
    ok("2000자를 넘으면 400", long.status === 400, String(long.status));
    const empty = await fetch(`${BASE}/api/leads/feedback`, { method: "POST", headers: { origin: BASE }, body: JSON.stringify({ name: "x", note: "  " }) });
    ok("빈 내용은 400", empty.status === 400, String(empty.status));
  } else {
    ok(`연결이 없으면(${MODE}) 안내가 뜨고 내용은 지워지지 않음`, await p.getByRole("alert").filter({ hasText: "슬랙 연결이 아직 안 되어 있습니다" }).waitFor({ timeout: 10000 }).then(() => true).catch(() => false) && (await p.getByLabel("발견한 문제·재현 방법").inputValue()).includes("종료 항목"));
    ok("슬랙(외부)으로 아무것도 나가지 않음", (await slack("/_posts")).length === 0);
  }
  ok("페이지 오류 없음", errs.length === 0, errs.join(" | "));
  await b.close();
  console.log(fail ? `FAIL ${fail}` : "ALL PASS");
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
