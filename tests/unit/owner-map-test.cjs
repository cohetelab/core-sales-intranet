// 시트 '담당자' 칸의 글자를 영업 이름으로 맞추는 규칙: 현재 팀원(Ian·Connor·문상협(Kevin)·남진승(Jay))과 퇴사자(Luna·Leo)를 섞지 않는다.
const { load } = require("../support/run.cjs");
const { parseInquirySheet, recordToCustomer, planBalancedAssignment } = load("lead-sheet");
const reps = load("sales-reps");
let fail = 0;
const ok = (n, c, x = "") => { console.log(`${c ? "✓" : "✗"} ${n}${x ? "  " + x : ""}`); if (!c) fail++; };

const IAN = "이익재(Ian)", CON = "김세현(Connor)", KEV = "문상협(Kevin)", JAY = "남진승(Jay)";
const H = "날짜,상호명,연락처,이메일,단계,서비스 구분,유입 경로,예산,문의,문의 종류,담당자,가능성,최근 연락일,리터치 일정,1차 상담 내용,다음 액션 플랜,계약 금액,메모";
let n = 0;
const rowFor = (owner) => `2026-11-01 10:00,고객${++n},010-5000-${String(n).padStart(4, "0")},,,영상 제작,홈페이지,,,,${owner},,,,,,,`;
const customersFor = (owners) => {
  const r = parseInquirySheet([H, ...owners.map(rowFor)].join("\n"));
  if (!r.ok) throw new Error(r.error);
  return r.records.map((x) => recordToCustomer(x, "2026-11-10T00:00:00.000Z"));
};
const one = (owner) => customersFor([owner])[0];
const ownerOf = (owner) => one(owner).owner;
const former = (owner) => one(owner).tags.find((t) => t.startsWith("이전 담당: "));

ok("영업 목록: Ian · Connor · 문상협(Kevin) · 남진승(Jay)", reps.SALES_REPS.join() === `${IAN},${CON},${KEV},${JAY}`);
ok("퇴사자 목록: Luna · Leo (문상협(Kevin)은 팀에 합류해서 뺌)", reps.FORMER_REPS.join() === "김유진(Luna),양용준(Leo)" && !reps.FORMER_REPS.includes(KEV));
ok("현재 팀원과 퇴사자 이름이 겹치지 않음", reps.FORMER_REPS.every((f) => !reps.SALES_REPS.includes(f)));

// 기존 팀원
ok("'이익재(Ian)' → Ian · 'Ian' → Ian · 'ian님' → Ian", ownerOf(IAN) === IAN && ownerOf("Ian") === IAN && ownerOf("ian님") === IAN);
ok("'김세현(Connor)' → Connor", ownerOf(CON) === CON);

// 새 팀원
ok("'문상협(Kevin)' → Kevin 담당(시트에 이 이름으로 남아 있던 옛 담당 건도 그의 담당으로 읽힘)", ownerOf(KEV) === KEV && !former(KEV), `${ownerOf(KEV)} / ${former(KEV)}`);
ok("'남진승(Jay)' → Jay 담당", ownerOf(JAY) === JAY && !former(JAY));
ok("영문 이름만 적어도: 'Kevin' → Kevin · 'Jay' → Jay", ownerOf("Kevin") === KEV && ownerOf("Jay") === JAY);
ok("대소문자·공백이 달라도: ' kevin ' · 'JAY' · '문상협(kevin) '", ownerOf(" kevin ") === KEV && ownerOf("JAY") === JAY && ownerOf("문상협(kevin) ") === KEV);

// 비슷한 이름
ok("'Jaybird' · 'Kevinson' 같은 다른 단어는 팀원이 아님(영문 이름이 단어일 때만)", ownerOf("Jaybird") === "미배정" && ownerOf("Kevinson") === "미배정");

// 퇴사자
ok("'김유진(Luna)' · '양용준(Leo)'는 이전 담당(미배정 + 원래 이름 보관)", ownerOf("김유진(Luna)") === "미배정" && former("김유진(Luna)") === "이전 담당: 김유진(Luna)" && ownerOf("양용준(Leo)") === "미배정" && former("양용준(Leo)") === "이전 담당: 양용준(Leo)");
ok("퇴사자 표기가 대소문자·앞뒤 공백이 달라도 이전 담당", ownerOf("  김유진(luna) ") === "미배정" && !!former("  김유진(luna) "));
ok("영문 이름만(Luna·Leo)은 영업 목록에 없어 이전 담당 규칙에도 안 걸리고 원래 이름이 보관됨", ownerOf("Luna") === "미배정" && former("Luna") === "이전 담당: Luna");

// 한 시트 안
const mixed = customersFor([KEV, "Kevin", JAY, "김유진(Luna)", IAN, "양용준(Leo)"]);
const count = (o) => mixed.filter((c) => c.owner === o).length;
ok("한 시트 안: Kevin 2건('문상협(Kevin)'·'Kevin') · Jay 1건 · Ian 1건 · 이전 담당 2건(Luna·Leo)", count(KEV) === 2 && count(JAY) === 1 && count(IAN) === 1 && mixed.filter((c) => c.tags.some((t) => t.startsWith("이전 담당"))).length === 2);

// 균등 배분
const plan = planBalancedAssignment(["a", "b", "c", "d", "e", "f", "g", "h"], { [IAN]: 0, [CON]: 0, [KEV]: 0, [JAY]: 0 });
ok("미배정 8건을 4명에게 균등 배분(2건씩)", reps.SALES_REPS.every((r) => plan[r].length === 2), JSON.stringify(Object.fromEntries(Object.entries(plan).map(([k, v]) => [k, v.length]))));
const plan2 = planBalancedAssignment(["a", "b", "c"], { [IAN]: 10, [CON]: 5, [KEV]: 0, [JAY]: 0 });
ok("이미 맡은 건수가 적은 사람부터 한 건씩: 3건이면 Kevin 2 · Jay 1(Ian 10 · Connor 5건 보유자에게는 가지 않음)", plan2[KEV].length === 2 && plan2[JAY].length === 1 && plan2[CON].length === 0 && plan2[IAN].length === 0, JSON.stringify(Object.fromEntries(Object.entries(plan2).map(([k, v]) => [k, v.length]))));

// 기록 줄의 작성자 표기는 괄호 안 영문 이름(예: [11.20 16:30 Kevin])
const { noteLine } = load("lead-fields");
ok("상담 기록 줄 작성자: '문상협(Kevin)' → Kevin · '남진승(Jay)' → Jay", /^\[\d\d\.\d\d \d\d:\d\d Kevin\] 내용$/.test(noteLine(KEV, "내용")) && /^\[\d\d\.\d\d \d\d:\d\d Jay\] 내용$/.test(noteLine(JAY, "내용")));

console.log(fail ? `FAIL ${fail}` : "ALL PASS");
process.exit(fail ? 1 : 0);
