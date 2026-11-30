// 시트 '담당자' 칸의 글자를 영업 이름으로 맞추는 규칙: 현재 팀원(Ian·Connor·Kevin·Jay)과 퇴사자(Luna·Leo·문상협(Kevin))를 섞지 않는다.
const { load } = require("../support/run.cjs");
const { parseInquirySheet, recordToCustomer } = load("lead-sheet");
const reps = load("sales-reps");
let fail = 0;
const ok = (n, c, x = "") => { console.log(`${c ? "✓" : "✗"} ${n}${x ? "  " + x : ""}`); if (!c) fail++; };

const H = "날짜,상호명,연락처,이메일,단계,서비스 구분,유입 경로,예산,문의,문의 종류,담당자,가능성,최근 연락일,리터치 일정,1차 상담 내용,다음 액션 플랜,계약 금액,메모";
let n = 0;
const rowFor = (owner) => `2026-11-01 10:00,고객${++n},010-5000-${String(n).padStart(4, "0")},,,영상 제작,홈페이지,,,,${owner},,,,,,,`;
const csv = (owners) => [H, ...owners.map(rowFor)].join("\n");
const customersFor = (owners) => {
  const r = parseInquirySheet(csv(owners));
  if (!r.ok) throw new Error(r.error);
  return r.records.map((x) => recordToCustomer(x, "2026-11-10T00:00:00.000Z"));
};
const one = (owner) => customersFor([owner])[0];
const ownerOf = (owner) => one(owner).owner;
const former = (owner) => one(owner).tags.find((t) => t.startsWith("이전 담당: "));

ok("영업 목록: Ian · Connor · Kevin · Jay", reps.SALES_REPS.join() === "이익재(Ian),김세현(Connor),Kevin,Jay");
ok("퇴사자 목록: Luna · Leo · 문상협(Kevin)", reps.FORMER_REPS.join() === "김유진(Luna),양용준(Leo),문상협(Kevin)");
ok("현재 팀원과 퇴사자 이름이 겹치지 않음", reps.FORMER_REPS.every((f) => !reps.SALES_REPS.includes(f)));

// 현재 팀원
ok("'이익재(Ian)' → Ian · 'Ian' → Ian · 'ian님' → Ian", ownerOf("이익재(Ian)") === "이익재(Ian)" && ownerOf("Ian") === "이익재(Ian)" && ownerOf("ian님") === "이익재(Ian)");
ok("'김세현(Connor)' → Connor", ownerOf("김세현(Connor)") === "김세현(Connor)");
ok("'Kevin' → 새 팀원 Kevin(담당 배정됨)", ownerOf("Kevin") === "Kevin" && !former("Kevin"));
ok("'Jay' → 새 팀원 Jay", ownerOf("Jay") === "Jay" && !former("Jay"));
ok("대소문자·공백이 달라도: ' kevin ' · 'JAY'", ownerOf(" kevin ") === "Kevin" && ownerOf("JAY") === "Jay");

// 이름이 비슷해도 섞이지 않음
ok("'Jaybird' · 'Kevinson' 같은 다른 단어는 팀원이 아님(영문 이름이 단어일 때만)", ownerOf("Jaybird") === "미배정" && ownerOf("Kevinson") === "미배정");

// 퇴사자
ok("'문상협(Kevin)'은 새 Kevin이 아니라 이전 담당으로 남음(미배정 + 원래 이름 보관)", ownerOf("문상협(Kevin)") === "미배정" && former("문상협(Kevin)") === "이전 담당: 문상협(Kevin)", `${ownerOf("문상협(Kevin)")} / ${former("문상협(Kevin)")}`);
ok("'김유진(Luna)' · '양용준(Leo)'도 이전 담당", ownerOf("김유진(Luna)") === "미배정" && former("김유진(Luna)") === "이전 담당: 김유진(Luna)" && ownerOf("양용준(Leo)") === "미배정" && former("양용준(Leo)") === "이전 담당: 양용준(Leo)");
ok("퇴사자 표기가 대소문자·앞뒤 공백이 달라도 이전 담당", ownerOf("  문상협(kevin) ") === "미배정" && !!former("  문상협(kevin) "));

// 한 시트 안에서 같이 있어도 따로 센다
const mixed = customersFor(["Kevin", "문상협(Kevin)", "Kevin", "Jay", "김유진(Luna)", "이익재(Ian)"]);
const count = (o) => mixed.filter((c) => c.owner === o).length;
ok("한 시트 안: 새 Kevin 2건 · Jay 1건 · Ian 1건 · 이전 담당 2건(문상협·Luna)", count("Kevin") === 2 && count("Jay") === 1 && count("이익재(Ian)") === 1 && mixed.filter((c) => c.tags.some((t) => t.startsWith("이전 담당"))).length === 2);

// 균등 배분
const plan = (load("lead-sheet")).planBalancedAssignment(["a", "b", "c", "d", "e", "f", "g", "h"], { "이익재(Ian)": 0, "김세현(Connor)": 0, Kevin: 0, Jay: 0 });
ok("미배정 8건을 4명에게 균등 배분(2건씩)", reps.SALES_REPS.every((r) => plan[r].length === 2), JSON.stringify(Object.fromEntries(Object.entries(plan).map(([k, v]) => [k, v.length]))));
const plan2 = load("lead-sheet").planBalancedAssignment(["a", "b", "c"], { "이익재(Ian)": 10, "김세현(Connor)": 5, Kevin: 0, Jay: 0 });
ok("이미 맡은 건수가 적은 사람부터 한 건씩: 3건이면 Kevin 2 · Jay 1(Ian 10 · Connor 5건 보유자에게는 가지 않음)", plan2.Kevin.length === 2 && plan2.Jay.length === 1 && plan2["김세현(Connor)"].length === 0 && plan2["이익재(Ian)"].length === 0, JSON.stringify(Object.fromEntries(Object.entries(plan2).map(([k, v]) => [k, v.length]))));

console.log(fail ? `FAIL ${fail}` : "ALL PASS");
process.exit(fail ? 1 : 0);
