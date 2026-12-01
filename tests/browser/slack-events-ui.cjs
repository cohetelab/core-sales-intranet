// 슬랙 이벤트 수신 경로: 서명 검사 · 주소 확인 응답 · 재전송 무시 (실제 슬랙 호출 없이)
const crypto = require("crypto");
const BASE = "http://localhost:3010", SECRET = "test-signing-secret";
const MODE = process.argv[2] || "configured";
let fail = 0;
const ok = (name, cond, extra = "") => { console.log(`${cond ? "✓" : "✗"} ${name}${extra ? "  " + extra : ""}`); if (!cond) fail++; };
const post = (body, { ts = String(Math.floor(Date.now() / 1000)), secret = SECRET, sig, headers = {} } = {}) => {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  const signature = sig ?? "v0=" + crypto.createHmac("sha256", secret).update(`v0:${ts}:${raw}`).digest("hex");
  return fetch(`${BASE}/api/slack/events`, { method: "POST", headers: { "content-type": "application/json", "x-slack-request-timestamp": ts, "x-slack-signature": signature, ...headers }, body: raw });
};

(async () => {
  const challenge = await post({ type: "url_verification", challenge: "abc123" });
  const cj = await challenge.json().catch(() => ({}));
  ok("주소 확인 요청에 challenge 값을 돌려줌", challenge.status === 200 && cj.challenge === "abc123", `${challenge.status} ${JSON.stringify(cj)}`);
  const badSig = await post({ type: "url_verification", challenge: "x" }, { secret: "wrong" });
  ok("서명이 틀리면 401", badSig.status === 401, String(badSig.status));
  const noSig = await fetch(`${BASE}/api/slack/events`, { method: "POST", body: "{}" });
  ok("서명 헤더가 없으면 401", noSig.status === 401, String(noSig.status));
  const stale = await post({ type: "url_verification", challenge: "x" }, { ts: String(Math.floor(Date.now() / 1000) - 600) });
  ok("10분 지난 요청은 401(재전송 공격 방지)", stale.status === 401, String(stale.status));
  const retry = await post({ type: "event_callback", team_id: "T080BQMV02Y", event: { type: "reaction_added" } }, { headers: { "x-slack-retry-num": "1" } });
  const rj = await retry.json().catch(() => ({}));
  ok("슬랙 재전송은 처리하지 않고 200(중복 방지)", retry.status === 200 && rj.retry === "ignored", JSON.stringify(rj));
  const other = await post({ type: "event_callback", team_id: "T_OTHER", event: { type: "reaction_added", reaction: "ian", item: { type: "message", channel: "C080LPYSU0N", ts: "1.1" } } });
  ok("다른 워크스페이스 이벤트도 200으로만 받고 처리 안 함", other.status === 200, String(other.status));
  const broken = await post("{not json");
  ok("깨진 본문은 400", broken.status === 400, String(broken.status));
  console.log(fail ? `FAIL ${fail}` : "ALL PASS");
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
