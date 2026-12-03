import { adminAuthenticated, sameOrigin } from "@/lib/share-auth";
import {
  categoryExists, listReferenceContent, referenceDatabaseConfigured, saveReferenceVideo,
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

function parseVideo(body: Record<string, unknown>): Omit<ReferenceVideo, "id"> | string {
  const categoryId = Number(body.categoryId);
  if (!Number.isSafeInteger(categoryId) || categoryId < 1) return "카테고리를 선택해 주세요.";
  const brand = inputString(body, "brand", 120);
  const product = inputString(body, "product", 300);
  const poster = inputString(body, "poster", 2048);
  const videoUrl = inputString(body, "v", 2048) || inputString(body, "mp4", 2048);
  const sourceUrl = inputString(body, "sourceUrl", 2048);
  if (!brand || !product) return "브랜드와 제품을 입력해 주세요.";
  if (!poster || !validMediaUrl(poster)) return "공개 썸네일 URL을 확인해 주세요.";
  if (!videoUrl || !validMediaUrl(videoUrl)) return "재생 가능한 MP4 또는 WebM URL을 입력해 주세요.";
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
  const parsed = parseVideo(body as Record<string, unknown>);
  if (typeof parsed === "string") return json({ error: parsed }, 400);
  const id = Number((body as Record<string, unknown>).id);
  if (update && (!Number.isSafeInteger(id) || id < 1)) return json({ error: "영상 번호를 확인해 주세요." }, 400);
  try {
    if (!await categoryExists(parsed.categoryId)) return json({ error: "카테고리를 찾을 수 없습니다." }, 400);
    const saved = await saveReferenceVideo(parsed, update ? id : undefined);
    return saved ? json({ video: saved }, update ? 200 : 201) : json({ error: "영상을 찾을 수 없습니다." }, 404);
  } catch (error) {
    console.error("reference-admin save failed", error);
    return json({ error: "레퍼런스를 저장하지 못했습니다." }, 502);
  }
}

export async function POST(request: Request) { return save(request, false); }
export async function PUT(request: Request) { return save(request, true); }
