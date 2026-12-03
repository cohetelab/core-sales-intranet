import "server-only";

import { Pool } from "pg";

export type ReferenceCategory = { id: number; slug: string; label: string; visible: boolean };
export type ReferenceReviewStatus = "draft" | "in_review" | "changes_requested" | "published";
export type ReferenceVideo = {
  id: number;
  categoryId: number;
  brand: string;
  product: string;
  g: string;
  cat: string;
  views: string;
  er: string;
  poster: string;
  v: string;
  mp4: string;
  sourceUrl: string;
  vs: string;
  q: string;
  featuredRank: string;
  order: number;
  visible: boolean;
  reviewStatus: ReferenceReviewStatus;
  reviewNote: string;
  submittedAt: string;
  reviewedAt: string;
  publishedAt: string;
};

let pool: Pool | undefined;

export function referenceDatabaseConfigured() {
  return Boolean(process.env.REFERENCE_DATABASE_URL);
}

function database() {
  const connectionString = process.env.REFERENCE_DATABASE_URL;
  if (!connectionString) throw new Error("reference_database_unconfigured");
  pool ??= new Pool({ connectionString, max: 2, idleTimeoutMillis: 20_000 });
  return pool;
}

const toCategory = (row: { id: string; slug: string; body: { label?: string }; visible: boolean }): ReferenceCategory => ({
  id: Number(row.id), slug: row.slug, label: row.body.label ?? row.slug, visible: row.visible,
});

const toVideo = (row: { id: string; category_id: string; body: Record<string, unknown>; sort_order: number; visible: boolean }): ReferenceVideo => {
  const value = (key: string) => typeof row.body[key] === "string" ? row.body[key] as string : String(row.body[key] ?? "");
  const status = value("reviewStatus");
  const reviewStatus: ReferenceReviewStatus = row.visible ? "published" : status === "in_review" || status === "changes_requested" ? status : "draft";
  return {
    id: Number(row.id), categoryId: Number(row.category_id), brand: value("brand"), product: value("product"),
    g: value("g"), cat: value("cat"), views: value("views"), er: value("er"), poster: value("poster"),
    v: value("v"), mp4: value("mp4"), sourceUrl: value("sourceUrl"), vs: value("vs"), q: value("q"), featuredRank: value("featuredRank"),
    order: row.sort_order, visible: row.visible, reviewStatus, reviewNote: value("reviewNote"),
    submittedAt: value("submittedAt"), reviewedAt: value("reviewedAt"), publishedAt: value("publishedAt"),
  };
};

export async function listReferenceContent() {
  const db = database();
  const [categories, videos] = await Promise.all([
    db.query("SELECT id, slug, body, visible FROM categories ORDER BY sort_order, id"),
    db.query("SELECT id, category_id, body, sort_order, visible FROM videos ORDER BY sort_order, id LIMIT 5000"),
  ]);
  return { categories: categories.rows.map(toCategory), videos: videos.rows.map(toVideo) };
}

export async function categoryExists(id: number) {
  const result = await database().query("SELECT 1 FROM categories WHERE id = $1", [id]);
  return result.rowCount === 1;
}

export async function categoryIsVisible(id: number) {
  const result = await database().query("SELECT 1 FROM categories WHERE id = $1 AND visible = true", [id]);
  return result.rowCount === 1;
}

export async function getReferenceVideo(id: number) {
  const result = await database().query("SELECT id, category_id, body, sort_order, visible FROM videos WHERE id = $1", [id]);
  return result.rows[0] ? toVideo(result.rows[0]) : null;
}

export async function saveReferenceVideo(video: Omit<ReferenceVideo, "id">, id?: number, expectedStatus?: ReferenceReviewStatus) {
  const body: Record<string, unknown> = { ...video };
  delete body.id;
  if (id) {
    const result = await database().query(
      "UPDATE videos SET category_id=$1, body=body || $2::jsonb, sort_order=$3, visible=$4 WHERE id=$5 AND CASE WHEN visible THEN 'published' WHEN body->>'reviewStatus' IN ('in_review','changes_requested') THEN body->>'reviewStatus' ELSE 'draft' END=$6 RETURNING id, category_id, body, sort_order, visible",
      [video.categoryId, JSON.stringify(body), video.order, video.visible, id, expectedStatus],
    );
    return result.rows[0] ? toVideo(result.rows[0]) : null;
  }
  const result = await database().query(
    "INSERT INTO videos(category_id, body, sort_order, visible) VALUES ($1,$2,$3,$4) RETURNING id, category_id, body, sort_order, visible",
    [video.categoryId, JSON.stringify(body), video.order, video.visible],
  );
  return toVideo(result.rows[0]);
}
