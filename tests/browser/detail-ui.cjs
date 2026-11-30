// 고객 상세 창: 담당자 선택(시트의 담당자 칸) · 제안서 링크 저장(상담 내용 칸에 줄로 쌓임, 삭제는 표시만 쌓임).
const { chromium } = require("../support/pw.cjs");
const BASE = "http://localhost:3010", FAKE = "http://127.0.0.1:4020";
let fail = 0;
const ok = (name, cond, extra = "") => { console.log(`${cond ? "✓" : "✗"} ${name}${extra ? "  " + extra : ""}`); if (!cond) fail++; };
const admin = (op, body = {}) => fetch(`${FAKE}/admin/${op}`, { method: "POST", body: JSON.stringify(body) }).then((r) => r.json());
const C = { stage: 4, owner: 10, consult: 14, contract: 16 };
const NL = String.fromCharCode(10);

(async () => {
  await admin("append", { cells: { 0: "2026-11-01 09:00", 1: "상세A", 2: "010-8200-0001", 5: "영상 제작", 6: "홈페이지" } });
  await admin("append", { cells: { 0: "2026-11-01 09:00", 1: "상세B", 2: "010-8200-0002", 5: "영상 제작", 6: "홈페이지", [C.owner]: "이익재(Ian)", [C.consult]: "[11.02 10:00 Ian] (전화) 통화" } });
  await admin("append", { cells: { 0: "2026-11-01 09:00", 1: "상세C", 2: "010-8200-0003", 5: "영상 제작", 6: "홈페이지", [C.consult]: "[11.02 10:00 Ian] (제안서) javascript:alert(1)" + NL + "[11.02 10:01 Ian] (제안서) 정상 | https://example.com/ok" } });

  await admin("append", { cells: { 0: "2026-11-01 09:00", 1: "단계D", 2: "010-8200-0004", 5: "영상 제작", 6: "홈페이지", [C.stage]: "제안서 전달" } });
  await admin("append", { cells: { 0: "2026-11-01 09:00", 1: "단계E", 2: "010-8200-0005", 5: "영상 제작", 6: "META", [C.stage]: "부재중" } });

  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1500, height: 1500 } });
  const p = await ctx.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(String(e).slice(0, 200)));
  let dialogs = 0; p.on("dialog", (d) => { dialogs++; void d.dismiss(); }); // 스크립트가 실행되면 alert 창이 뜬다 → 뜨면 실패
  const until = async (fn, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await p.waitForTimeout(250); } return false; };
  const rowOf = async (name) => (await admin("dump")).rows.filter((r) => r[1] === name).slice(-1)[0];
  const lines = async (name) => ((await rowOf(name))[C.consult] || "").split(NL);

  await p.goto(`${BASE}/leads`, { waitUntil: "networkidle" });
  await p.getByRole("combobox", { name: "내 이름" }).click(); await p.getByRole("option", { name: "김세현(Connor)" }).click();
  await p.getByLabel("리드 화면 비밀번호").fill("lead-pass"); await p.getByRole("button", { name: "들어가기" }).click();
  await p.waitForSelector("text=시트가 원본입니다");
  const open = async (name) => {
    await p.getByLabel("리드 검색").fill(name); await p.waitForTimeout(300);
    await p.getByRole("button", { name, exact: true }).click();
    await p.waitForSelector('[aria-label="제안서"]');
  };
  const dlg = () => p.getByRole("dialog");
  const prop = () => p.getByRole("region", { name: "제안서" });

  // 1) 담당자 선택
  await open("상세A");
  ok("상세 창 맨 위에 담당자 선택이 있음(지금은 미배정)", (await dlg().getByRole("combobox", { name: "담당자 선택" }).innerText()).includes("미배정"));
  await dlg().getByRole("combobox", { name: "담당자 선택" }).click();
  const opts = (await p.getByRole("option").allInnerTexts()).map((t) => t.trim());
  ok("선택지: 미배정 + 영업 4명", opts.join() === "미배정,이익재(Ian),김세현(Connor),문상협(Kevin),남진승(Jay)", opts.join());
  await p.getByRole("option", { name: "문상협(Kevin)" }).click();
  ok("시트의 담당자 칸이 바뀜", await until(async () => (await rowOf("상세A"))[C.owner] === "문상협(Kevin)"), (await rowOf("상세A"))[C.owner]);
  ok("상세 창 제목 아래 '담당 문상협(Kevin)'으로 갱신", await until(async () => (await dlg().innerText()).includes("담당 문상협(Kevin)")));
  await dlg().getByRole("combobox", { name: "담당자 선택" }).click();
  await p.getByRole("option", { name: "미배정" }).click();
  ok("미배정으로 되돌리면 시트 담당자 칸이 비워짐", await until(async () => (await rowOf("상세A"))[C.owner] === ""));

  // 2) 제안서: 처음엔 비어 있음 · 잘못된 링크
  ok("처음에는 '저장된 제안서가 없습니다'", (await prop().innerText()).includes("저장된 제안서가 없습니다"));
  ok("링크가 비어 있으면 추가 버튼이 잠김", await prop().getByRole("button", { name: "제안서 추가" }).isDisabled());
  for (const [bad, text] of [["javascript:alert(1)", "http 또는 https"], ["제안서파일", "https:// 로 시작"], ["https://user:pw@example.com/a", "로그인 정보"], ["https://exa mple.com", "공백"]]) {
    await prop().getByLabel("제안서 링크").fill(bad);
    await prop().getByRole("button", { name: "제안서 추가" }).click();
    ok(`잘못된 링크(${bad.slice(0, 22)})는 저장하지 않고 안내`, await until(async () => (await prop().getByRole("alert").count()) === 1 && (await prop().getByRole("alert").innerText()).includes(text)), await prop().getByRole("alert").count().then(String));
  }
  ok("거절된 뒤에도 시트에는 아무 줄도 쓰이지 않음", ((await rowOf("상세A"))[C.consult] || "") === "");

  // 3) 추가
  await prop().getByLabel("제안서 이름(선택)").fill("1차 견적서");
  await prop().getByLabel("제안서 링크").fill("https://docs.google.com/document/d/abc/edit");
  await prop().getByRole("button", { name: "제안서 추가" }).click();
  ok("저장 안내 '제안서를 저장했습니다'", await until(async () => (await prop().getByRole("status").filter({ hasText: "제안서를 저장했습니다" }).count()) === 1));
  const a1 = prop().getByRole("link", { name: "제안서 열기: 1차 견적서" });
  ok("목록에 이름이 보이고 링크는 새 창(noopener)으로 열림", (await a1.count()) === 1 && (await a1.getAttribute("href")) === "https://docs.google.com/document/d/abc/edit" && (await a1.getAttribute("target")) === "_blank" && /noopener/.test((await a1.getAttribute("rel")) || ""));
  ok("입력칸은 저장 뒤 비워짐", (await prop().getByLabel("제안서 링크").inputValue()) === "" && (await prop().getByLabel("제안서 이름(선택)").inputValue()) === "");
  ok("시트 상담 내용: '[날짜 시각 Connor] (제안서) 1차 견적서 | 링크' 한 줄", await until(async () => { const l = await lines("상세A"); return l.length === 1 && /^\[\d\d\.\d\d \d\d:\d\d Connor\] \(제안서\) 1차 견적서 \| https:\/\/docs\.google\.com\/document\/d\/abc\/edit$/.test(l[0]); }), (await lines("상세A")).join(" / "));
  // 이름 없이 · scheme 없이
  await prop().getByLabel("제안서 링크").fill("notion.so/page-2");
  await prop().getByLabel("제안서 링크").press("Enter");
  ok("scheme 없는 주소는 https를 붙여 저장 · 이름이 없으면 사이트 주소가 제목", await until(async () => (await prop().getByRole("link", { name: "제안서 열기: notion.so" }).count()) === 1) && (await prop().getByRole("link", { name: "제안서 열기: notion.so" }).getAttribute("href")) === "https://notion.so/page-2");
  ok("제안서 2개가 저장 순서대로", (await prop().getByRole("list", { name: "제안서 목록" }).getByRole("listitem").count()) === 2);
  // 중복
  await prop().getByLabel("제안서 링크").fill("https://notion.so/page-2");
  await prop().getByRole("button", { name: "제안서 추가" }).click();
  ok("같은 링크·같은 이름은 '이미 저장된 링크입니다'", await until(async () => (await prop().getByRole("alert").filter({ hasText: "이미 저장된 링크" }).count()) === 1));
  // HTML이 섞인 이름은 글자 그대로
  await prop().getByLabel("제안서 이름(선택)").fill("<b>굵게</b><img src=x onerror=alert(1)>");
  await prop().getByLabel("제안서 링크").fill("https://example.com/html");
  await prop().getByRole("button", { name: "제안서 추가" }).click();
  await until(async () => (await prop().getByRole("list", { name: "제안서 목록" }).getByRole("listitem").count()) === 3);
  ok("이름에 HTML이 있어도 태그로 해석되지 않고 글자로만 보임(스크립트 실행 없음)", (await prop().locator("b, img").count()) === 0 && dialogs === 0 && (await prop().innerText()).includes("<b>굵게</b>"), `dialogs=${dialogs}`);

  // 4) 상담 기록 폼과 같이 쓸 수 있음(제안서 저장 뒤에도 충돌 안내가 뜨지 않고 이어서 기록 가능)
  ok("제안서를 저장한 뒤 상담 기록 폼에 '시트에서 바뀌었습니다' 안내가 뜨지 않음", (await dlg().getByText("시트에서 이 고객의 내용이 바뀌었습니다").count()) === 0);
  ok("제안서 줄만 있는 고객은 '첫 컨택 완료' 버튼이 계속 보임(제안서 저장은 컨택이 아님)", (await dlg().getByRole("button", { name: "첫 컨택 완료" }).count()) === 1);
  ok("상담 히스토리 건수는 0건(제안서 줄은 컨택 차수에 안 들어감)", !(await dlg().innerText()).includes("상담 히스토리 · 1건") && (await dlg().getByRole("listitem", { name: "제안서 기록" }).count()) >= 1);
  await dlg().getByLabel("상담 내용 추가").fill("제안서 보내고 통화");
  await dlg().getByRole("button", { name: "시트에 저장" }).click();
  ok("이어서 상담 기록 저장: 제안서 줄 뒤에 '(전화) 제안서 보내고 통화' 줄", await until(async () => { const l = await lines("상세A"); return l.length === 4 && /\(전화\) 제안서 보내고 통화$/.test(l[3]) && /\(제안서\) 1차 견적서/.test(l[0]); }), (await lines("상세A")).join(" / "));
  ok("그 뒤에도 제안서 3개가 그대로 보임", (await prop().getByRole("list", { name: "제안서 목록" }).getByRole("listitem").count()) === 3);
  ok("히스토리: 컨택 1차는 상담 기록, 제안서 줄은 차수 없이 작은 줄", (await dlg().innerText()).includes("상담 히스토리 · 1건"));

  // 5) 삭제(두 번 눌러 확인) · 줄은 남고 삭제 표시가 쌓임
  await prop().getByRole("button", { name: "제안서 삭제: 1차 견적서" }).click();
  ok("삭제를 누르면 확인 단계(삭제/취소)가 나오고 아직 지워지지 않음", (await prop().getByRole("button", { name: "제안서 삭제 확인: 1차 견적서" }).count()) === 1 && (await prop().getByRole("link", { name: "제안서 열기: 1차 견적서" }).count()) === 1);
  await prop().getByRole("button", { name: "취소" }).click();
  ok("취소하면 그대로", (await prop().getByRole("link", { name: "제안서 열기: 1차 견적서" }).count()) === 1 && (await prop().getByRole("button", { name: "제안서 삭제 확인: 1차 견적서" }).count()) === 0);
  await prop().getByRole("button", { name: "제안서 삭제: 1차 견적서" }).click();
  await prop().getByRole("button", { name: "제안서 삭제 확인: 1차 견적서" }).click();
  ok("삭제 후 목록에서 빠짐(3 → 2개)", await until(async () => (await prop().getByRole("list", { name: "제안서 목록" }).getByRole("listitem").count()) === 2) && (await prop().getByRole("link", { name: "제안서 열기: 1차 견적서" }).count()) === 0);
  ok("시트: 원래 추가 줄은 남고 '(제안서삭제) 링크' 표시가 뒤에 쌓임", await until(async () => { const l = await lines("상세A"); return l.some((x) => /\(제안서\) 1차 견적서 \|/.test(x)) && /\(제안서삭제\) https:\/\/docs\.google\.com\/document\/d\/abc\/edit$/.test(l[l.length - 1]); }), (await lines("상세A")).slice(-2).join(" / "));
  // 같은 링크를 다시 저장하면 살아남
  await prop().getByLabel("제안서 이름(선택)").fill("수정본");
  await prop().getByLabel("제안서 링크").fill("https://docs.google.com/document/d/abc/edit");
  await prop().getByRole("button", { name: "제안서 추가" }).click();
  ok("삭제한 링크를 다시 저장하면 새 이름으로 다시 보임", await until(async () => (await prop().getByRole("link", { name: "제안서 열기: 수정본" }).count()) === 1));

  // 6) 새로고침해도 시트에서 다시 읽어 그대로 · 고객별로 분리
  await p.reload({ waitUntil: "networkidle" });
  await p.waitForSelector("text=시트가 원본입니다");
  await open("상세A");
  ok("새로고침 후에도 제안서 3개(수정본 · notion.so · HTML 이름)가 시트에서 다시 읽힘", (await prop().getByRole("list", { name: "제안서 목록" }).getByRole("listitem").count()) === 3 && (await prop().getByRole("link", { name: "제안서 열기: 수정본" }).count()) === 1);
  await p.keyboard.press("Escape");
  await open("상세B");
  ok("다른 고객(상세B)에는 보이지 않음", (await prop().innerText()).includes("저장된 제안서가 없습니다"));
  ok("상세B는 이미 담당(Ian)이라 담당자 선택에 Ian이 보임", (await dlg().getByRole("combobox", { name: "담당자 선택" }).innerText()).includes("이익재(Ian)"));
  await p.keyboard.press("Escape");
  // 손으로 고친 깨진 줄
  await open("상세C");
  ok("시트에 손으로 적은 깨진 줄(javascript:)은 무시하고 정상 링크만 보임", (await prop().getByRole("list", { name: "제안서 목록" }).getByRole("listitem").count()) === 1 && (await prop().getByRole("link", { name: "제안서 열기: 정상" }).getAttribute("href")) === "https://example.com/ok");

  // 7) 시트 단계 세부 값: 칸반 열로 묶이더라도 시트의 값 그대로 보이고 고를 수 있음
  const stageSel = () => dlg().getByRole("combobox", { name: "시트 단계 선택" });
  await p.keyboard.press("Escape");
  await p.goto(`${BASE}/pipeline`, { waitUntil: "networkidle" });
  await p.waitForSelector("text=시트가 원본입니다");
  await p.getByLabel("딜 검색").fill("단계D"); await p.waitForTimeout(300);
  await p.getByRole("button", { name: "단계D 카드" }).click();
  await p.waitForSelector('[aria-label="시트 단계 선택"]');
  ok("시트에 '제안서 전달'인 고객은 선택에 그대로 보임(제안 열로 뭉개지지 않음)", (await stageSel().innerText()).includes("제안서 전달"));
  await stageSel().click();
  const sopts = (await p.getByRole("option").allInnerTexts()).map((t) => t.trim());
  ok("선택지: 시트 단계 값 그대로(성사는 계약 열 안내로 잠김)", sopts.join() === "리드,부재중,연락됨,딜 (제안중),제안서 전달,견적서 전달,계약서 전달,성사 (계약 열로 옮겨 입력)", sopts.join());
  ok("성사 항목은 선택할 수 없음", await p.getByRole("option", { name: /^성사/ }).isDisabled());
  await p.getByRole("option", { name: "견적서 전달" }).click();
  ok("고르면 시트 단계 칸이 '견적서 전달'로 바뀜", await until(async () => (await rowOf("단계D"))[C.stage] === "견적서 전달"), (await rowOf("단계D"))[C.stage]);
  ok("상담 기록에 '(단계) 제안서 전달 → 견적서 전달' 줄이 남음", await until(async () => (await lines("단계D")).some((x) => /\(단계\) 제안서 전달 → 견적서 전달$/.test(x))));
  ok("같은 제안 열이라 단계 선택이 '견적서 전달'로 유지", await until(async () => (await stageSel().innerText()).includes("견적서 전달")));
  // 제안 단계에서도 계약 금액 입력 가능(시트의 계약 금액 칸)
  ok("제안 단계에서도 계약 금액 입력칸이 있음", (await dlg().getByLabel("계약 금액(원)").count()) === 1);
  await dlg().getByLabel("계약 금액(원)").fill("3300000");
  await dlg().getByRole("button", { name: "시트에 저장" }).click();
  ok("시트 '계약 금액' 칸에 ₩3,300,000", await until(async () => (await rowOf("단계D"))[C.contract] === "₩3,300,000"), (await rowOf("단계D"))[C.contract]);
  ok("금액을 넣어도 단계는 '견적서 전달' 그대로(계약으로 바뀌지 않음)", (await rowOf("단계D"))[C.stage] === "견적서 전달");
  await p.keyboard.press("Escape");
  await p.goto(`${BASE}/pipeline`, { waitUntil: "networkidle" });
  await p.waitForSelector("text=시트가 원본입니다");
  const colOf = (s) => p.locator(`[data-stage="${s}"]`);
  await p.getByLabel("딜 검색").fill("단계D"); await p.waitForTimeout(300);
  const cardD = colOf("proposal").getByRole("button", { name: "단계D 카드" });
  ok("칸반: 제안 열에 카드가 있고 '견적서 전달' 표시 + 금액 표시", (await cardD.count()) === 1 && (await cardD.getByLabel("시트 단계 견적서 전달").count()) === 1 && (await cardD.innerText()).includes("330만원"), (await cardD.innerText().catch(() => "")).replace(NL, " "));
  await p.getByLabel("딜 검색").fill("단계E"); await p.waitForTimeout(300);
  const cardE = colOf("lead").getByRole("button", { name: "단계E 카드" });
  ok("칸반: '부재중'은 리드 열에 있고 '부재중' 표시", (await cardE.count()) === 1 && (await cardE.getByLabel("시트 단계 부재중").count()) === 1);
  await p.getByLabel("딜 검색").fill("단계D"); await p.waitForTimeout(300);
  await cardD.dragTo(colOf("discovery"), { targetPosition: { x: 120, y: 200 } });
  ok("다른 열(상담)로 옮기면 시트 단계가 '연락됨'으로 바뀜", await until(async () => (await rowOf("단계D"))[C.stage] === "연락됨"));

  ok("스크립트 실행·페이지 오류 없음", dialogs === 0 && errs.length === 0, `dialogs=${dialogs} ${errs.join(" | ")}`);
  await b.close();
  console.log(fail ? `FAIL ${fail}` : "ALL PASS");
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
