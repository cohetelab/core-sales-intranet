const crypto = require("crypto");
const { load } = require("../support/run.cjs");
const s = load("slack-sync");
let fail = 0;
const ok = (n, c, x = "") => { console.log(`${c ? "✓" : "✗"} ${n}${x ? "  " + x : ""}`); if (!c) fail++; };

// 서명 검사
const secret = "s3cret", ts = String(Math.floor(Date.now() / 1000)), body = '{"a":1}';
const sig = "v0=" + crypto.createHmac("sha256", secret).update(`v0:${ts}:${body}`).digest("hex");
ok("서명이 맞으면 통과", s.verifySlackSignature(body, ts, sig, secret) === true);
ok("본문이 바뀌면 거절", s.verifySlackSignature(body + " ", ts, sig, secret) === false);
ok("비밀이 다르면 거절", s.verifySlackSignature(body, ts, sig, "other") === false);
ok("서명·시각이 없으면 거절", s.verifySlackSignature(body, null, sig, secret) === false && s.verifySlackSignature(body, ts, null, secret) === false);
ok("5분이 지난 요청은 거절(재전송 공격 방지)", s.verifySlackSignature(body, String(Number(ts) - 400), "v0=" + crypto.createHmac("sha256", secret).update(`v0:${Number(ts) - 400}:${body}`).digest("hex"), secret) === false);
ok("비밀이 비어 있으면 거절", s.verifySlackSignature(body, ts, sig, "") === false);

// 이모지 → 담당자
const e = s.emojiOwners();
ok("코너 이모지(커스텀 이름)·ian·jay 가 담당자로 매핑", e["black-and-red-modern-finance-logo-2"] === "김세현(Connor)" && e.ian === "이익재(Ian)" && e.jay === "남진승(Jay)");
ok("확인 표시 같은 다른 이모지는 매핑 없음", e["흰색_확인_표시"] === undefined && e.thumbsup === undefined);
const e2 = s.emojiOwners(JSON.stringify({ ":kevin:": "문상협(Kevin)", bad: "아무개", x: 3 }));
ok("환경변수로 이모지 추가(콜론 허용) · 영업 담당자가 아닌 값은 무시", e2.kevin === "문상협(Kevin)" && e2.bad === undefined && e2.x === undefined);
ok("환경변수 JSON이 깨져도 기본값 유지", s.emojiOwners("{not json").ian === "이익재(Ian)");

// 슬랙 이름 → 담당자
ok("표시 이름에서 담당자 찾기", s.repFromSlackName("Connor Kim (김세현)") === "김세현(Connor)" && s.repFromSlackName("Ian Lee (이익재)") === "이익재(Ian)" && s.repFromSlackName("Jay Nam (남진승)") === "남진승(Jay)" && s.repFromSlackName("Kevin Mun (문상협)") === "문상협(Kevin)");
ok("영업이 아닌 사람은 null(조이·요한·Zapier)", ["조이", "요한", "Zapier", "정민서"].every((n) => s.repFromSlackName(n) === null));
ok("영문 이름이 다른 단어의 일부면 매칭 안 함(Jayden ≠ Jay)", s.repFromSlackName("Jayden Park") === null);

// 연락처 → 리드 id
const zap = "유입일 : 2026-11-30 00:00\n서비스 구분 : 국내 인플루언서 마케팅\n상호명 : 하루바른\n담당자명 : (미기재)\n연락처 : 1035494421\n이메일 : a@b.com";
ok("Zapier 글의 연락처로 리드 id (앞자리 0 복원)", s.leadIdFromSlackText(zap) === "lead-01035494421");
ok("070 번호도 복원", s.leadIdFromSlackText("연락처 : 7048204443") === "lead-07048204443");
ok("이미 0으로 시작하면 그대로 · 하이픈 제거", s.leadIdFromSlackText("연락처 : 010-3549-4421") === "lead-01035494421");
ok("연락처가 없거나 너무 짧으면 null", s.leadIdFromSlackText("상호명 : 하루바른") === null && s.leadIdFromSlackText("연락처 : 123") === null);

// 글 정리 · 메모 줄
ok("멘션·링크·특수문자·줄바꿈 정리", s.plainSlackText("확인 <@U123> <https://a.com|자료> &amp; <https://b.com>\n다음 &lt;주> <!channel>") === "확인 @U123 자료 (https://a.com) & https://b.com 다음 <주>", s.plainSlackText("확인 <@U123> <https://a.com|자료> &amp; <https://b.com>\n다음 &lt;주> <!channel>"));
const T = String(Date.parse("2026-11-30T11:18:00Z") / 1000); // KST 20:18
const line = s.memoLine("김세현(Connor)", T, "1차 상담 완료\n내용 : 회신 完");
ok("메모 줄 형식: [Slack MM.DD 이름] 본문(KST 날짜)", line === "[Slack 11.30 Connor] 1차 상담 완료 내용 : 회신 完", line);
ok("같은 댓글은 중복으로 판단 · 다른 댓글은 아님", s.alreadyInMemo("앞 메모\n" + line, line) === true && s.alreadyInMemo("앞 메모", line) === false);
ok("글머리 기호·공백·줄바꿈이 달라도 같은 댓글이면 중복", s.alreadyInMemo("[Slack 11.30 Connor] 1차 상담 완료 내용 : 이메일 회신 完", s.memoLine("김세현(Connor)", T, "1차 상담 완료\n내용 :\n• 이메일 회신 完")) === true);
ok("링크 라벨이 주소 그대로면 한 번만 · 다르면 라벨(주소)", s.plainSlackText("<http://nvalliance.kr|nvalliance.kr>") === "nvalliance.kr" && s.plainSlackText("<https://a.com/x|자료>") === "자료 (https://a.com/x)");
ok("기존 메모 뒤에 줄바꿈으로 이어 붙임 · 비어 있으면 그대로", s.appendMemo("앞 메모", line) === "앞 메모\n" + line && s.appendMemo("", line) === line);
ok("1000자를 넘으면 붙이지 않음(null)", s.appendMemo("가".repeat(990), line) === null && s.appendMemo("가".repeat(900), "나".repeat(90)) !== null);

console.log(fail ? `FAIL ${fail}` : "ALL PASS");
process.exit(fail ? 1 : 0);
