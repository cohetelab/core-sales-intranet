import { adminAuthenticated, sameOrigin } from "@/lib/share-auth";
import {
  categoryExists, categoryIsVisible, getReferenceVideo, listReferenceContent, referenceDatabaseConfigured, saveReferenceVideo,
  type ReferenceVideo,
} from "@/lib/reference-admin-db";

export const runtime = "nodejs";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const unauthorized = () => json({ error: "관리자 로그인이 필요합니다." }, 401);
const unavailable = () => json({ error: "레퍼런스 데이터베이스 연결이 설정되지 않았습니다." }, 503);

export async function GET() {
  if (!await adminAuthenticated()) return unauthorized();
  if (!referenceDatabaseConfigured()) return unavailable();
  try {
    return json(await listReferenceContent());
  } catch (error) {
    console.error("reference-admin list failed", error);
    return json({ error: "레퍼런스 목록을 불러오지 못했습니다." }, 502);
  }
}

function inputString(body: Record<string, unknown>, key: string, max: number) {
  const value = body[key];
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function validMediaUrl(value: string) {
  if (/^\/uploads\/[\w./-]+$/.test(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || (process.env.NODE_ENV !== "production" && url.protocol === "http:");
  } catch { return false; }
}

type EditableVideo = Omit<ReferenceVideo, "id" | "reviewStatus" | "reviewNote" | "submittedAt" | "reviewedAt" | "publishedAt">;

function parseVideo(body: Record<string, unknown>, requireMedia: boolean): EditableVideo | string {
  const categoryId = Number(body.categoryId);
  if (!Number.isSafeInteger(categoryId) || categoryId < 1) return "카테고리를 선택해 주세요.";
  const brand = inputString(body, "brand", 120);
  const product = inputString(body, "product", 300);
  const poster = inputString(body, "poster", 2048);
  const videoUrl = inputString(body, "v", 2048) || inputString(body, "mp4", 2048);
  const sourceUrl = inputString(body, "sourceUrl", 2048);
  if (!brand || !product) return "브랜드와 제품을 입력해 주세요.";
  if ((requireMedia && !poster) || (poster && !validMediaUrl(poster))) return "공개 썸네일 URL을 확인해 주세요.";
  if ((requireMedia && !videoUrl) || (videoUrl && !validMediaUrl(videoUrl))) return "재생 가능한 MP4 또는 WebM URL을 입력해 주세요.";
  if (sourceUrl && !validMediaUrl(sourceUrl)) return "게시물 원본 URL을 확인해 주세요.";
  const order = Number(body.order);
  if (!Number.isSafeInteger(order) || order < 0 || order > 1_000_000) return "표시 순서를 확인해 주세요.";
  return {
    categoryId, brand, product, poster, v: videoUrl, mp4: videoUrl, sourceUrl,
    g: inputString(body, "g", 80), cat: inputString(body, "cat", 80),
    views: inputString(body, "views", 40), er: inputString(body, "er", 40),
    vs: inputString(body, "vs", 2048), q: inputString(body, "q", 40),
    featuredRank: inputString(body, "featuredRank", 10), order, visible: body.visible === true,
  };
}

async function save(request: Request, update: boolean) {
  if (!sameOrigin(request)) return json({ error: "요청 출처를 확인할 수 없습니다." }, 403);
  if (!await adminAuthenticated()) return unauthorized();
  if (!referenceDatabaseConfigured()) return unavailable();
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "입력 내용을 확인해 주세요." }, 400);
  const input = body as Record<string, unknown>;
  const id = Number(input.id);
  if (update && (!Number.isSafeInteger(id) || id < 1)) return json({ error: "영상 번호를 확인해 주세요." }, 400);
  try {
    if (!update) {
      const parsed = parseVideo(input, false);
      if (typeof parsed === "string") return json({ error: parsed }, 400);
      if (!await categoryExists(parsed.categoryId)) return json({ error: "카테고리를 찾을 수 없습니다." }, 400);
      const saved = await saveReferenceVideo({ ...parsed, visible: false, reviewStatus: "draft", reviewNote: "", submittedAt: "", reviewedAt: "", publishedAt: "" });
      return json({ video: saved }, 201);
    }

    const existing = await getReferenceVideo(id);
    if (!existing) return json({ error: "레퍼런스를 찾을 수 없습니다." }, 404);
    const action = input.action ?? "save";
    const now = new Date().toISOString();
    let next: Omit<ReferenceVideo, "id">;
    if (action === "save" || action === "submit") {
      if (existing.reviewStatus !== "draft" && existing.reviewStatus !== "changes_requested") return json({ error: "검토 중이거나 공개된 항목은 먼저 검토 결과를 처리해 주세요." }, 409);
      const parsed = parseVideo(input, action === "submit");
      if (typeof parsed === "string") return json({ error: parsed }, 400);
      if (!await categoryExists(parsed.categoryId)) return json({ error: "카테고리를 찾을 수 없습니다." }, 400);
      next = { ...existing, ...parsed, reviewStatus: action === "submit" ? "in_review" : existing.reviewStatus,
        reviewNote: action === "submit" ? "" : existing.reviewNote, submittedAt: action === "submit" ? now : existing.submittedAt, visible: false };
    } else if (action === "request_changes") {
      if (existing.reviewStatus !== "in_review") return json({ error: "검토 중인 항목만 수정 요청할 수 있습니다." }, 409);
      const reviewNote = inputString(input, "reviewNote", 1000);
      if (!reviewNote) return json({ error: "수정이 필요한 이유를 입력해 주세요." }, 400);
      next = { ...existing, reviewStatus: "changes_requested", reviewNote, reviewedAt: now, visible: false };
    } else if (action === "publish") {
      if (existing.reviewStatus !== "in_review") return json({ error: "검토 중인 항목만 공개할 수 있습니다." }, 409);
      if (input.playbackConfirmed !== true) return json({ error: "미리보기에서 영상 재생을 확인해 주세요." }, 400);
      const checked = parseVideo(existing as unknown as Record<string, unknown>, true);
      if (typeof checked === "string") return json({ error: checked }, 400);
      if (!await categoryIsVisible(existing.categoryId)) return json({ error: "공개 카테고리를 선택해 주세요." }, 400);
      next = { ...existing, reviewStatus: "published", reviewNote: "", reviewedAt: now, publishedAt: now, visible: true };
    } else if (action === "unpublish") {
      if (existing.reviewStatus !== "published") return json({ error: "공개된 항목만 비공개로 전환할 수 있습니다." }, 409);
      next = { ...existing, reviewStatus: "draft", visible: false };
    } else return json({ error: "알 수 없는 검토 작업입니다." }, 400);

    const saved = await saveReferenceVideo(next, id, existing.reviewStatus);
    return saved ? json({ video: saved }) : json({ error: "상태가 변경되었습니다. 목록을 새로고침하고 다시 확인해 주세요." }, 409);
  } catch (error) {
    console.error("reference-admin save failed", error);
    return json({ error: "레퍼런스를 저장하지 못했습니다." }, 502);
  }
}

export async function POST(request: Request) { return save(request, false); }
export async function PUT(request: Request) { return save(request, true); }
