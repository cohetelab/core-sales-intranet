import "server-only";

import { alreadyInMemo, appendMemo, emojiOwners, leadIdFromSlackText, memoLine, repFromSlackName } from "@/lib/slack-sync";
import { UNASSIGNED } from "@/lib/sales-reps";
import { assignOwners, getSnapshot, writeFields } from "@/lib/sheet-source";

// 슬랙 이벤트 → 코어 세일즈 반영. 모든 동작은 여러 번 실행돼도 같은 결과가 되게 만든다(슬랙이 이벤트를 다시 보낼 수 있다).

export const slackTeam = () => (process.env.SLACK_TEAM_ID ?? "T080BQMV02Y").trim();
export const leadsChannel = () => (process.env.SLACK_LEADS_CHANNEL ?? "C080LPYSU0N").trim();

type SlackReply<T> = ({ ok: true } & T) | { ok: false; error?: string };

async function slackApi<T>(method: string, params: Record<string, string>): Promise<SlackReply<T>> {
  const token = (process.env.SLACK_BOT_TOKEN ?? "").trim();
  if (!token) return { ok: false, error: "no_token" };
  try {
    const res = await fetch(`https://slack.com/api/${method}?${new URLSearchParams(params)}`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    return (await res.json()) as SlackReply<T>;
  } catch {
    return { ok: false, error: "unreachable" };
  }
}

type SlackMessage = { text?: string; user?: string; ts?: string; thread_ts?: string; bot_id?: string };

// 동작 결과를 #core-sales-dev 에 한 줄로 알린다(DEV_SLACK_WEBHOOK_URL 이 없으면 알리지 않는다). 연락처 등 개인정보는 넣지 않는다.
async function note(text: string) {
  const raw = (process.env.DEV_SLACK_WEBHOOK_URL ?? "").trim();
  if (!raw.startsWith("https://hooks.slack.com/services/")) return;
  try {
    await fetch(raw, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: `[슬랙 연동] ${text}` }), signal: AbortSignal.timeout(8_000), redirect: "error" });
  } catch {
    /* 알림 실패는 무시 */
  }
}

export const devNote = note;

async function messageAt(channel: string, ts: string): Promise<SlackMessage | null> {
  const r = await slackApi<{ messages?: SlackMessage[] }>("conversations.history", { channel, latest: ts, inclusive: "true", limit: "1" });
  if (!r.ok) return null;
  const m = r.messages?.[0];
  return m && m.ts === ts ? m : null;
}

async function parentOf(channel: string, threadTs: string): Promise<SlackMessage | null> {
  const r = await slackApi<{ messages?: SlackMessage[] }>("conversations.replies", { channel, ts: threadTs, limit: "1" });
  return r.ok ? (r.messages?.[0] ?? null) : null;
}

async function companyOf(id: string): Promise<string> {
  const snap = await getSnapshot({ fresh: false });
  return snap.customers.find((c) => c.id === id)?.company ?? id;
}

// 리드 글에 담당자 이모지가 달림 → 아직 미배정이면 그 담당으로 배정. 이미 다른 담당이면 덮어쓰지 않고 알린다.
async function onReaction(evt: { reaction?: string; user?: string; item?: { type?: string; channel?: string; ts?: string } }) {
  if (evt.item?.type !== "message" || evt.item.channel !== leadsChannel() || !evt.item.ts || !evt.reaction) return;
  const owner = emojiOwners(process.env.SLACK_EMOJI_OWNERS)[evt.reaction];
  if (!owner) return;
  const msg = await messageAt(evt.item.channel, evt.item.ts);
  const id = msg?.text ? leadIdFromSlackText(msg.text) : null;
  if (!id) return;
  const snap = await getSnapshot({ fresh: true });
  const customer = snap.customers.find((c) => c.id === id);
  if (!customer) {
    await note(`이모지(${owner}) 리드를 코어 세일즈에서 찾지 못했습니다(${id.slice(-4)}).`);
    return;
  }
  if (customer.owner === owner) return;
  if (customer.owner !== UNASSIGNED) {
    await note(`${customer.company}: 슬랙은 ${owner}, 코어 세일즈는 ${customer.owner} 담당이라 바꾸지 않았습니다. 확인이 필요합니다.`);
    return;
  }
  const result = await assignOwners([id], owner, owner);
  await note(result[id]?.ok ? `${customer.company} → 담당 ${owner} 로 배정했습니다.` : `${customer.company} 배정에 실패했습니다(${result[id]?.reason ?? "unknown"}).`);
}

// 영업 담당자가 리드 글의 스레드에 댓글을 담 → 그 리드 메모에 이어 붙임
async function onMessage(evt: { channel?: string; user?: string; text?: string; ts?: string; thread_ts?: string; subtype?: string; bot_id?: string }) {
  if (evt.channel !== leadsChannel() || !evt.thread_ts || !evt.ts || evt.thread_ts === evt.ts || !evt.user || evt.bot_id) return;
  if (evt.subtype && evt.subtype !== "file_share") return; // 수정·삭제·참여 알림 등은 제외
  const text = (evt.text ?? "").trim();
  if (!text) return;
  const who = await slackApi<{ user?: { real_name?: string; profile?: { display_name?: string; real_name?: string } } }>("users.info", { user: evt.user });
  if (!who.ok) return;
  const names = [who.user?.profile?.display_name, who.user?.real_name, who.user?.profile?.real_name].filter(Boolean).join(" ");
  const rep = repFromSlackName(names);
  if (!rep) return; // 영업 담당자가 아닌 사람의 댓글은 옮기지 않는다
  const parent = await parentOf(evt.channel, evt.thread_ts);
  const id = parent?.text ? leadIdFromSlackText(parent.text) : null;
  if (!id) return;
  const snap = await getSnapshot({ fresh: true });
  const raw = snap.meta[id]?.raw;
  if (!raw) {
    await note(`댓글을 옮길 리드를 코어 세일즈에서 찾지 못했습니다(${id.slice(-4)}).`);
    return;
  }
  const line = memoLine(rep, evt.ts, text);
  const current = raw.memo ?? "";
  if (alreadyInMemo(current, line)) return;
  const next = appendMemo(current, line);
  const company = await companyOf(id);
  if (next === null) {
    await note(`${company}: 메모가 1000자를 넘어 ${rep}의 슬랙 댓글을 붙이지 못했습니다. 시트에서 직접 정리해 주세요.`);
    return;
  }
  const result = await writeFields(id, { memo: next }, { memo: current }, rep);
  await note(result.memo?.ok ? `${company} 메모에 ${rep}의 슬랙 댓글을 붙였습니다.` : `${company} 메모 저장에 실패했습니다(${result.memo?.reason ?? "unknown"}).`);
}

export async function handleSlackEvent(body: { team_id?: string; event?: { type?: string } & Record<string, unknown> }) {
  if (body.team_id !== slackTeam() || !body.event) return;
  try {
    if (body.event.type === "reaction_added") await onReaction(body.event as Parameters<typeof onReaction>[0]);
    else if (body.event.type === "message") await onMessage(body.event as Parameters<typeof onMessage>[0]);
  } catch (error) {
    console.error("slack-sync: failed", error instanceof Error ? error.message : "unknown");
    await note("슬랙 연동 처리 중 오류가 났습니다. 시트와 슬랙을 확인해 주세요.");
  }
}

