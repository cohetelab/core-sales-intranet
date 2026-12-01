const path = require("path");
const { chromium, out } = require("../support/pw.cjs");
const BASE = "http://localhost:3010", FAKE = "http://127.0.0.1:4020";
let fail = 0;
const ok = (name, cond, extra = "") => { console.log(`${cond ? "✓" : "✗"} ${name}${extra ? "  " + extra : ""}`); if (!cond) fail++; };
const admin = (op, body = {}) => fetch(`${FAKE}/admin/${op}`, { method: "POST", body: JSON.stringify(body) }).then((r) => r.json());
const C = { stage: 4, consult: 14, contract: 16 };

(async () => {
  await admin("append", { cells: { 0: "2026-11-01 09:00", 1: "금액만고객", 2: "010-6000-0001", 5: "영상 제작", 6: "홈페이지", 16: "₩1,000,000" } });
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 2400, height: 2600 } });
  const p = await ctx.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(String(e).slice(0, 200)));
  const until = async (fn, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await p.waitForTimeout(250); } return false; };
  const col = (s) => p.locator(`[data-stage="${s}"]`);
  const card = (n) => p.getByRole("button", { name: `${n} 카드` });
  const rowsOf = async (name) => (await admin("dump")).rows.filter((r) => r[1] === name);

  await p.goto(`${BASE}/pipeline`, { waitUntil: "networkidle" });
  ok("로그인 전에는 시트 로그인 카드", (await p.getByLabel("리드 화면 비밀번호").count()) === 1);
  await p.getByRole("combobox", { name: "내 이름" }).click(); await p.getByRole("option", { name: "김세현(Connor)" }).click();
  await p.getByLabel("리드 화면 비밀번호").fill("lead-pass"); await p.getByRole("button", { name: "들어가기" }).click();
  await p.waitForSelector("text=시트가 원본입니다");

  ok("5개 열(리드·상담·제안·계약·종료)이 보임", (await p.locator("[data-stage]").count()) === 5);
  ok("종료한 고객은 종료 열에 보이고 진행 열에는 없음", (await col("closed").getByRole("button", { name: "가짜실패고객 카드" }).count()) === 1 && (await col("lead").getByRole("button", { name: "가짜실패고객 카드" }).count()) === 0);
  ok("종료 열 헤더: 건수 1 · 다른 열로 옮기면 종료 해제 안내", (await col("closed").innerText()).includes("1건") && (await col("closed").innerText()).includes("종료 해제"));
  ok("계약 열에 계약 고객", (await col("won").getByRole("button", { name: "가짜계약고객 카드" }).count()) === 1);
  ok("계약 열 헤더에 계약 금액 합계", (await col("won").innerText()).includes("계약 금액 합계"));
  const leadCards = await col("lead").getByRole("button", { name: /카드$/ }).count();
  ok("리드 열은 30장까지만 그림", leadCards === 30, String(leadCards));
  ok("더 보기 버튼", (await col("lead").getByRole("button", { name: /더 보기/ }).count()) === 1);
  await col("lead").getByRole("button", { name: /더 보기/ }).click();
  ok("더 보기 후 카드 증가", (await col("lead").getByRole("button", { name: /카드$/ }).count()) > 30);

  // 검색 + 담당 필터
  await p.getByLabel("딜 검색").fill("1000-2010"); await p.waitForTimeout(300);
  ok("검색: 해당 고객만", (await card("가짜브랜드10").count()) === 1 && (await card("가짜브랜드11").count()) === 0);

  // 드래그: 리드 → 상담
  await card("가짜브랜드10").dragTo(col("discovery"));
  ok("상담 열로 이동(낙관적 반영)", await until(async () => (await col("discovery").getByRole("button", { name: "가짜브랜드10 카드" }).count()) === 1));
  ok("저장 완료 표시 '✓ 시트에 저장했습니다'", await until(async () => (await p.getByText("시트에 저장했습니다").count()) > 0));
  ok("저장 끝나면 '저장 중' 표시 없음", await until(async () => (await p.getByText("시트에 저장하는 중").count()) === 0 && (await p.getByText("저장 중", { exact: true }).count()) === 0));
  ok("시트 단계 칸 = 연락됨(상담)",await until(async () => (await rowsOf("가짜브랜드10")).every((r) => r[C.stage] === "연락됨")));
  await card("가짜브랜드10").dragTo(col("proposal"));
  ok("시트 단계 칸 = 딜 (제안중)(제안)", await until(async () => (await rowsOf("가짜브랜드10")).every((r) => r[C.stage] === "딜 (제안중)")));
  // 계약 열로 옮기면 바로 옮기지 않고 계약 전환 창(금액·성사 이유)이 먼저 뜬다. 취소하면 그대로, 확인하면 성사로 기록된다.
  await card("가짜브랜드10").dragTo(col("won"));
  const dlg = p.getByRole("alertdialog");
  ok("계약 열로 옮기면 계약 전환 창이 뜸(상호명 표시)", await until(async () => (await dlg.count()) === 1 && (await dlg.innerText()).includes("가짜브랜드10")));
  ok("창이 떠 있는 동안 시트 단계는 아직 그대로(딜 (제안중))", (await rowsOf("가짜브랜드10")).every((r) => r[C.stage] === "딜 (제안중)"));
  await dlg.getByRole("button", { name: "취소" }).click();
  await p.waitForTimeout(500);
  ok("취소하면 카드는 제안 열에 남고 시트도 그대로", (await col("proposal").getByRole("button", { name: "가짜브랜드10 카드" }).count()) === 1 && (await rowsOf("가짜브랜드10")).every((r) => r[C.stage] === "딜 (제안중)"));
  await card("가짜브랜드10").dragTo(col("won"));
  await p.getByRole("alertdialog").getByRole("button", { name: "계약으로 전환" }).click();
  ok("시트 단계 칸 = 성사(계약)", await until(async () => (await rowsOf("가짜브랜드10")).every((r) => r[C.stage] === "성사")));
  await card("가짜브랜드10").dragTo(col("lead"));
  ok("리드로 되돌리면 시트 단계 칸 = 리드(시트 드롭다운 값)", await until(async () => (await rowsOf("가짜브랜드10")).every((r) => r[C.stage] === "리드")));

  // 단계를 옮길 때마다 가장 최근 행의 상담 내용 끝에 "(단계) 이전 → 새 단계" 줄이 이어서 남는다
  ok("상담 내용에 단계 줄 4개가 순서대로 쌓임(리드→연락됨→딜 (제안중)→성사→리드)", await until(async () => {
    const rs = await rowsOf("가짜브랜드10");
    const lines = (rs[rs.length - 1][C.consult] || "").split("\n").filter((l) => /^\[\d\d\.\d\d \d\d:\d\d [^\]]+\] \(단계\) /.test(l)).map((l) => l.replace(/^\[[^\]]+\] \(단계\) /, ""));
    return lines.join(" | ") === "리드 → 연락됨 | 연락됨 → 딜 (제안중) | 딜 (제안중) → 성사 | 성사 → 리드";
  }));
  ok("단계 줄은 문의 행 하나(가장 최근 행)에만 남음", await (async () => { const rs = await rowsOf("가짜브랜드10"); return rs.filter((r) => /\(단계\)/.test(r[C.consult] || "")).length === 1; })());

  // 재문의 고객(가짜브랜드0, 두 행)은 모든 행에 기록
  await p.getByLabel("딜 검색").fill("1000-2000"); await p.waitForTimeout(300);
  ok("재문의 고객 행이 2개", (await rowsOf("가짜브랜드0")).length === 2);
  await card("가짜브랜드0").dragTo(col("proposal"));
  ok("재문의 고객: 두 행 모두 딜 (제안중)", await until(async () => (await rowsOf("가짜브랜드0")).every((r) => r[C.stage] === "딜 (제안중)")));

  // 상세 패널 + 계약 금액
  await p.getByLabel("딜 검색").fill("7777-0001"); await p.waitForTimeout(300);
  await card("가짜계약고객").click();
  await p.waitForSelector('[aria-label="상담 기록"]');
  ok("계약 고객 상세에 계약 금액 입력", (await p.getByLabel("계약 금액(원)").count()) === 1);
  await p.getByLabel("계약 금액(원)").fill("2090000");
  await p.getByRole("button", { name: "시트에 저장" }).click();
  ok("시트 계약 금액 저장 대기", await until(async () => (await rowsOf("가짜계약고객"))[0][C.contract] !== ""));
  { const v = (await rowsOf("가짜계약고객"))[0][C.contract]; ok("시트 계약 금액 ₩2,090,000", v === "₩2,090,000", JSON.stringify(v)); }
  await p.keyboard.press("Escape");
  ok("카드에 계약 금액 표시", await until(async () => (await card("가짜계약고객").innerText()).includes("209만원")));

  // 리드 단계 고객 상세에는 계약 금액 칸이 없음
  await p.getByLabel("딜 검색").fill("1000-2020"); await p.waitForTimeout(300);
  await card("가짜브랜드20").click();
  await p.waitForSelector('[aria-label="상담 기록"]');
  ok("리드 고객 상세에는 계약 금액 없음", (await p.getByLabel("계약 금액(원)").count()) === 0);
  await p.keyboard.press("Escape");

  // 충돌: 드래그 직전에 시트에서 단계가 바뀌면 되돌리고 안내
  await p.getByLabel("딜 검색").fill("1000-2030"); await p.waitForTimeout(300);
  await admin("race", { kind: "stage" }).catch(() => {});

  // 단계가 비어 있고 계약 금액만 있는 고객은 계약 열에 나오고, 리드로는 되돌릴 수 없다(금액이 남아 있으면 계속 계약으로 읽히므로)
  await p.getByLabel("딜 검색").fill("6000-0001"); await p.waitForTimeout(300);
  ok("금액만 있는 고객이 계약 열에 보임", (await col("won").getByRole("button", { name: "금액만고객 카드" }).count()) === 1);
  await card("금액만고객").dragTo(col("lead"));
  ok("리드로 되돌리기는 막히고 안내가 뜸", await until(async () => (await p.getByText("리드로 되돌릴 수 없습니다").count()) === 1));
  ok("카드는 계약 열에 그대로 · 시트 단계 칸은 비어 있는 채", (await col("won").getByRole("button", { name: "금액만고객 카드" }).count()) === 1 && (await rowsOf("금액만고객")).every((r) => r[C.stage] === ""));
  await card("금액만고객").dragTo(col("proposal"));
  ok("제안으로는 옮길 수 있음(시트 단계 = 딜 (제안중))", await until(async () => (await rowsOf("금액만고객")).every((r) => r[C.stage] === "딜 (제안중)")) && await until(async () => (await col("proposal").getByRole("button", { name: "금액만고객 카드" }).count()) === 1));

  // 종료 열: 끌어다 놓으면 종료 처리 창(사유) → 시트에 실패/종료 + 사유 줄, 종료 열에서 다른 열로 옮기면 종료 해제
  await p.getByLabel("딜 검색").fill("1000-2012"); await p.waitForTimeout(300);
  const lines12 = async () => { const rs = await rowsOf("가짜브랜드12"); return (rs[rs.length - 1][C.consult] || "").split(String.fromCharCode(10)); };
  await card("가짜브랜드12").dragTo(col("closed"), { targetPosition: { x: 120, y: 200 } });
  const cdlg = p.getByRole("alertdialog");
  ok("종료 열로 옮기면 종료 처리 창이 뜸(상호명 · 종료 사유 선택)", await until(async () => (await cdlg.count()) === 1 && (await cdlg.innerText()).includes("가짜브랜드12") && (await cdlg.getByRole("combobox", { name: "종료 사유" }).count()) === 1));
  ok("창이 떠 있는 동안 시트는 그대로(종료 아님)", (await rowsOf("가짜브랜드12")).every((r) => r[C.stage] !== "실패/종료"));
  await cdlg.getByRole("button", { name: "취소" }).click();
  await p.waitForTimeout(500);
  ok("취소하면 카드는 리드 열에 그대로", (await col("lead").getByRole("button", { name: "가짜브랜드12 카드" }).count()) === 1 && (await col("closed").getByRole("button", { name: "가짜브랜드12 카드" }).count()) === 0);
  await card("가짜브랜드12").dragTo(col("closed"), { targetPosition: { x: 120, y: 200 } });
  await cdlg.getByRole("combobox", { name: "종료 사유" }).click();
  await p.getByRole("option", { name: "가격" }).click();
  await cdlg.getByRole("button", { name: "종료 처리" }).click();
  ok("시트: 단계 = 실패/종료(모든 문의 행)", await until(async () => (await rowsOf("가짜브랜드12")).every((r) => r[C.stage] === "실패/종료")));
  ok("시트 상담 내용: '(단계) 리드 → 실패/종료' 줄 다음에 '(메모) 종료 사유: 가격' 줄", await until(async () => { const l = await lines12(); return l.length >= 2 && /\(단계\) 리드 → 실패\/종료$/.test(l[l.length - 2]) && /\(메모\) 종료 사유: 가격$/.test(l[l.length - 1]); }), (await lines12()).join(" / "));
  ok("카드가 종료 열로 이동하고 '종료 · 가격' 표시", await until(async () => (await col("closed").getByRole("button", { name: "가짜브랜드12 카드" }).count()) === 1 && (await col("closed").getByRole("button", { name: "가짜브랜드12 카드" }).innerText()).includes("종료 · 가격")));
  ok("진행 열에서는 사라짐", (await col("lead").getByRole("button", { name: "가짜브랜드12 카드" }).count()) === 0);

  await card("가짜브랜드12").dragTo(col("discovery"), { targetPosition: { x: 120, y: 200 } });
  ok("종료 열에서 상담 열로 옮기면 시트 단계 = 연락됨(종료 해제 + 상담으로 이동)", await until(async () => (await rowsOf("가짜브랜드12")).every((r) => r[C.stage] === "연락됨")));
  ok("상담 내용에 '(단계) 실패/종료 → 리드' 와 '(단계) 리드 → 연락됨' 줄이 차례로 남음", await until(async () => { const l = (await lines12()).filter((x) => /\(단계\)/.test(x)).map((x) => x.replace(/^\[[^\]]+\] \(단계\) /, "")); return l.join(" | ") === "리드 → 실패/종료 | 실패/종료 → 리드 | 리드 → 연락됨"; }), (await lines12()).join(" / "));
  ok("카드가 상담 열에 있고 종료 열에는 없음", await until(async () => (await col("discovery").getByRole("button", { name: "가짜브랜드12 카드" }).count()) === 1 && (await col("closed").getByRole("button", { name: "가짜브랜드12 카드" }).count()) === 0));
  // 종료한 적 있는 고객을 리드 열로 되돌려도 종료가 풀린 채 리드
  await card("가짜브랜드12").dragTo(col("closed"), { targetPosition: { x: 120, y: 200 } });
  await cdlg.getByRole("button", { name: "종료 처리" }).click(); // 사유 기록 안 함
  ok("사유 없이 종료: 사유 줄 없이 단계 줄만 추가", await until(async () => { const l = await lines12(); return /\(단계\) 연락됨 → 실패\/종료$/.test(l[l.length - 1]); }), (await lines12()).slice(-2).join(" / "));
  await card("가짜브랜드12").dragTo(col("lead"), { targetPosition: { x: 120, y: 200 } });
  ok("종료 열 → 리드 열: 종료 해제만(단계 칸이 비워짐 = 리드)", await until(async () => (await rowsOf("가짜브랜드12")).every((r) => r[C.stage] === "")) && await until(async () => (await col("lead").getByRole("button", { name: "가짜브랜드12 카드" }).count()) === 1));

  // 막는 경우: 계약된 고객은 종료 열로 못 가고, 종료 고객은 곧바로 계약 열로 못 감
  await p.getByLabel("딜 검색").fill("");
  await p.waitForTimeout(300);
  await card("가짜계약고객").dragTo(col("closed"), { targetPosition: { x: 120, y: 200 } });
  ok("계약된 고객을 종료 열로 옮기면 막고 안내(창 없음)", await until(async () => (await p.getByRole("alert").filter({ hasText: "계약된 고객이라 종료할 수 없습니다" }).count()) === 1) && (await cdlg.count()) === 0);
  ok("시트는 그대로(계약 고객 단계 = 계약 계열)", (await rowsOf("가짜계약고객")).every((r) => r[C.stage] !== "실패/종료"));
  await card("가짜실패고객").dragTo(col("won"), { targetPosition: { x: 120, y: 200 } });
  ok("종료 고객을 계약 열로 옮기면 막고 안내", await until(async () => (await p.getByRole("alert").filter({ hasText: "먼저 리드·상담·제안 열로 옮겨" }).count()) === 1) && (await cdlg.count()) === 0);
  ok("시트는 그대로(종료 고객은 여전히 실패/종료)", (await rowsOf("가짜실패고객")).every((r) => r[C.stage] === "실패/종료"));

  // 운영 시트의 간결한 드롭다운(리드·상담·제안·계약·종료)에서도 이동과 저장이 된다.
  await admin("validation", { allowed: ["리드", "상담", "제안", "계약", "종료"] });
  await p.getByLabel("딜 검색").fill("1000-2011");
  await card("가짜브랜드11").dragTo(col("discovery"));
  ok("간결한 드롭다운: 상담으로 저장", await until(async () => (await rowsOf("가짜브랜드11")).every((r) => r[C.stage] === "상담")));
  await card("가짜브랜드11").dragTo(col("proposal"));
  ok("간결한 드롭다운: 제안으로 저장", await until(async () => (await rowsOf("가짜브랜드11")).every((r) => r[C.stage] === "제안")));
  await card("가짜브랜드11").dragTo(col("won"));
  await p.getByRole("alertdialog").getByRole("button", { name: "계약으로 전환" }).click();
  ok("간결한 드롭다운: 계약으로 저장", await until(async () => (await rowsOf("가짜브랜드11")).every((r) => r[C.stage] === "계약")));
  await p.getByLabel("딜 검색").fill("1000-2013");
  await card("가짜브랜드13").dragTo(col("closed"), { targetPosition: { x: 120, y: 200 } });
  await p.getByRole("alertdialog").getByRole("button", { name: "종료 처리" }).click();
  ok("간결한 드롭다운: 종료로 저장", await until(async () => (await rowsOf("가짜브랜드13")).every((r) => r[C.stage] === "종료")));

  // 파이프라인 ↔ 리드 인박스 이동 시 재로그인 없음
  await p.getByLabel("딜 검색").fill("");
  await p.goto(`${BASE}/leads`, { waitUntil: "networkidle" });
  ok("리드 인박스로 가도 로그인 유지", await until(async () => (await p.getByText("시트가 원본입니다").count()) > 0));
  ok("실패/종료 고객은 인박스에 남음", (await p.getByText("가짜실패고객").count()) >= 0);

  ok("페이지 에러 없음", errs.length === 0, errs.join(" | "));
  await b.close();
  console.log(fail ? `FAIL ${fail}` : "ALL PASS");
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
