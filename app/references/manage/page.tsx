"use client";

import * as React from "react";
import Link from "next/link";
import { upload } from "@vercel/blob/client";
import { ArrowLeftIcon, ExternalLinkIcon, ImagePlusIcon, LockKeyholeIcon, PlusIcon, SearchIcon, UploadIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CORERANK_REFERENCES_URL } from "@/lib/corerank-references";
import type { Campaign } from "@/lib/campaign-store";
import type { Influencer } from "@/lib/influencer-data";
import { referencePrefill } from "@/lib/reference-prefill";
import type { ReferenceCategory, ReferenceReviewStatus, ReferenceVideo } from "@/lib/reference-admin-db";

type Draft = Omit<ReferenceVideo, "id"> & { id?: number };
const emptyDraft = (categoryId = 0): Draft => ({
  categoryId, brand: "", product: "", g: "", cat: "", views: "", er: "", poster: "", v: "", mp4: "", sourceUrl: "", vs: "", q: "",
  featuredRank: "", order: 0, visible: false, reviewStatus: "draft", reviewNote: "", submittedAt: "", reviewedAt: "", publishedAt: "",
});
const mediaUrl = (value: string) => value.startsWith("/uploads/") ? new URL(value, CORERANK_REFERENCES_URL).href : value;
const statusLabel: Record<ReferenceReviewStatus, string> = { draft: "초안", in_review: "검토 중", changes_requested: "수정 요청", published: "공개" };

function ReferenceThumbnail({ src, alt, className }: { src: string; alt: string; className: string }) {
  // Media can come from the reference site's uploads or a user-provided CDN URL.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={mediaUrl(src)} alt={alt} className={className} />;
}

async function responseJson(response: Response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "요청을 처리하지 못했습니다.");
  return data;
}

export default function ReferenceManagePage() {
  const [authenticated, setAuthenticated] = React.useState<boolean | null>(null);
  const [configured, setConfigured] = React.useState(true);
  const [password, setPassword] = React.useState("");
  const [categories, setCategories] = React.useState<ReferenceCategory[]>([]);
  const [videos, setVideos] = React.useState<ReferenceVideo[]>([]);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [search, setSearch] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [busy, setBusy] = React.useState(false);
  const [uploading, setUploading] = React.useState<"poster" | "video" | null>(null);
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const [prefillSource, setPrefillSource] = React.useState<string | null>(null);
  const [reviewNoteInput, setReviewNoteInput] = React.useState("");
  const [playbackConfirmed, setPlaybackConfirmed] = React.useState(false);
  const prefillHandled = React.useRef(false);

  const load = React.useCallback(async () => {
    const result = await responseJson(await fetch("/api/reference-admin", { cache: "no-store" }));
    setCategories(result.categories);
    setVideos(result.videos);
    return result as { categories: ReferenceCategory[]; videos: ReferenceVideo[] };
  }, []);

  React.useEffect(() => {
    let active = true;
    fetch("/api/share-admin", { cache: "no-store" }).then(responseJson).then(async (result) => {
      if (!active) return;
      setAuthenticated(Boolean(result.authenticated));
      setConfigured(Boolean(result.configured));
      if (result.authenticated) await load();
    }).catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "관리자 상태를 확인하지 못했습니다."); });
    return () => { active = false; };
  }, [load]);

  React.useEffect(() => {
    if (!authenticated || !categories.length || prefillHandled.current) return;
    const params = new URLSearchParams(window.location.search);
    const campaignId = params.get("campaignId");
    if (!campaignId) return;
    prefillHandled.current = true;
    Promise.resolve().then(() => {
      try {
        const campaigns = JSON.parse(window.localStorage.getItem("core-sales-campaigns-v1") ?? "[]") as Campaign[];
        const campaign = Array.isArray(campaigns) ? campaigns.find(item => item.id === campaignId) : undefined;
        if (!campaign) { setError("이 브라우저에서 캠페인을 찾지 못했습니다. 캠페인을 만든 브라우저에서 다시 열어 주세요."); return; }
        const creatorId = params.get("creatorId");
        const creator = creatorId ? campaign.creators?.find(item => item.influencerId === creatorId) : undefined;
        if (creatorId && !creator) { setError("캠페인에서 크리에이터를 찾지 못했습니다. 캠페인 상세에서 다시 선택해 주세요."); return; }
        const rawInfluencers = JSON.parse(window.localStorage.getItem("core-sales-influencers-v1") ?? "[]") as Influencer[];
        const influencer = Array.isArray(rawInfluencers) ? rawInfluencers.find(item => item.id === creatorId) : undefined;
        const filled = referencePrefill(campaign, creator, influencer);
        setDraft({ ...emptyDraft(), ...filled, order: Math.max(0, ...videos.map(video => video.order)) + 1 });
        setPrefillSource(`${campaign.name}${influencer ? ` · @${influencer.handle}` : ""}`);
        setNotice("캠페인 정보로 등록 폼을 채웠습니다. 카테고리·썸네일·영상 파일을 확인한 뒤 저장해 주세요.");
      } catch { setError("브라우저에 저장된 캠페인 정보를 읽지 못했습니다. 캠페인 상세에서 다시 열어 주세요."); }
    });
  }, [authenticated, categories, videos]);

  const filtered = React.useMemo(() => videos.filter((video) => {
    if (categoryFilter !== "all" && video.categoryId !== Number(categoryFilter)) return false;
    if (statusFilter !== "all" && video.reviewStatus !== statusFilter) return false;
    const keyword = search.trim().toLocaleLowerCase();
    return !keyword || [video.brand, video.product, video.g, video.cat].some(value => value.toLocaleLowerCase().includes(keyword));
  }), [videos, categoryFilter, statusFilter, search]);

  const setField = <K extends keyof Draft>(field: K, value: Draft[K]) => {
    setPlaybackConfirmed(false);
    setDraft(current => current ? { ...current, [field]: value } : current);
  };

  async function login(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      await responseJson(await fetch("/api/share-admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) }));
      setPassword(""); setAuthenticated(true); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "로그인하지 못했습니다."); }
    finally { setBusy(false); }
  }

  async function logout() {
    await fetch("/api/share-admin", { method: "DELETE" });
    setAuthenticated(false); setVideos([]); setDraft(null);
  }

  async function runAction(value: Draft, action: "save" | "submit" | "request_changes" | "publish" | "unpublish") {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await responseJson(await fetch("/api/reference-admin", {
        method: value.id ? "PUT" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...value, action, reviewNote: action === "request_changes" ? reviewNoteInput : value.reviewNote, playbackConfirmed: action === "publish" ? playbackConfirmed : undefined }),
      }));
      const refreshed = await load();
      setDraft(refreshed.videos.find(video => video.id === result.video.id) ?? null);
      setPrefillSource(null);
      setPlaybackConfirmed(false);
      setReviewNoteInput("");
      setNotice({ save: "비공개로 저장했습니다.", submit: "검토를 요청했습니다.", request_changes: "수정 요청을 기록했습니다.", publish: "공개 페이지에 발행했습니다.", unpublish: "비공개 초안으로 전환했습니다." }[action]);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "저장하지 못했습니다."); }
    finally { setBusy(false); }
  }

  async function uploadFile(file: File, field: "poster" | "video") {
    const allowed = field === "poster" ? ["image/jpeg", "image/png", "image/webp"] : ["video/mp4", "video/webm"];
    if (!allowed.includes(file.type)) { setError(field === "poster" ? "JPG, PNG, WebP 이미지만 업로드할 수 있습니다." : "MP4 또는 WebM 영상만 업로드할 수 있습니다."); return; }
    if (file.size > (field === "poster" ? 10 : 250) * 1024 * 1024) { setError("파일 크기가 허용 한도를 넘었습니다."); return; }
    setUploading(field); setError(""); setNotice("");
    try {
      const blob = await upload(`references/${field}/${file.name}`, file, { access: "public", handleUploadUrl: "/api/reference-admin/upload" });
      setPlaybackConfirmed(false);
      setDraft(current => current ? field === "poster" ? { ...current, poster: blob.url } : { ...current, v: blob.url, mp4: blob.url } : current);
      setNotice("업로드했습니다. 아래 저장 버튼을 눌러 레퍼런스에 반영하세요.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "업로드하지 못했습니다."); }
    finally { setUploading(null); }
  }

  const categoryName = (id: number) => categories.find(category => category.id === id)?.label ?? "분류 없음";
  const statusCount = (status: ReferenceReviewStatus) => videos.filter(video => video.reviewStatus === status).length;
  const locked = draft?.reviewStatus === "in_review" || draft?.reviewStatus === "published";

  return <div className="mx-auto w-full max-w-[1500px] space-y-5 pb-12">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <Link href="/references" className="mb-3 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="size-3.5" /> 레퍼런스 보기</Link>
        <h1 className="text-2xl font-semibold tracking-tight">레퍼런스 관리</h1>
        <p className="mt-1 text-sm text-muted-foreground">코어랭크 레퍼런스의 영상과 노출 상태를 관리합니다.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm"><a href={CORERANK_REFERENCES_URL} target="_blank" rel="noopener noreferrer"><ExternalLinkIcon className="size-4" /> 공개 페이지</a></Button>
        {authenticated && <Button variant="outline" size="sm" onClick={logout}>로그아웃</Button>}
      </div>
    </header>

    {error && <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">{error}</div>}
    {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}

    {authenticated === null ? <p className="text-sm text-muted-foreground">관리자 상태 확인 중…</p> : !configured ? <div className="rounded-2xl border p-6 text-sm text-muted-foreground">관리자 인증 설정이 필요합니다.</div> : !authenticated ? (
      <form onSubmit={login} className="max-w-md space-y-4 rounded-2xl border bg-card p-6 shadow-sm">
        <div className="flex items-center gap-2 font-semibold"><LockKeyholeIcon className="size-4" /> 관리자 로그인</div>
        <p className="text-sm text-muted-foreground">인트라넷의 전달 링크 관리와 같은 관리자 비밀번호를 사용합니다.</p>
        <div className="space-y-1.5"><Label htmlFor="reference-password">관리자 비밀번호</Label><Input id="reference-password" type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required /></div>
        <Button disabled={busy}>{busy ? "확인 중…" : "로그인"}</Button>
      </form>
    ) : <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(["draft", "in_review", "changes_requested", "published"] as const).map(status => <div key={status} className="rounded-2xl border bg-card p-4"><p className="text-xs text-muted-foreground">{statusLabel[status]}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{statusCount(status)}</p></div>)}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(360px,0.8fr)]">
        <section className="min-w-0 overflow-hidden rounded-2xl border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
            <div><h2 className="font-semibold">영상 목록</h2><p className="mt-0.5 text-xs text-muted-foreground">{filtered.length}개 표시</p></div>
            <Button size="sm" onClick={() => { setDraft({ ...emptyDraft((categories.find(category => category.visible) ?? categories[0])?.id), order: Math.max(0, ...videos.map(video => video.order)) + 1 }); setPrefillSource(null); setReviewNoteInput(""); setPlaybackConfirmed(false); setError(""); setNotice(""); }}><PlusIcon className="size-4" /> 새 레퍼런스</Button>
          </div>
          <div className="grid gap-2 border-b p-4 sm:grid-cols-[1fr_150px_120px]">
            <div className="relative"><SearchIcon className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="레퍼런스 검색" className="pl-9" placeholder="브랜드·제품 검색" value={search} onChange={event => setSearch(event.target.value)} /></div>
            <select aria-label="카테고리 필터" className="h-9 rounded-md border bg-background px-2 text-sm" value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)}><option value="all">전체 카테고리</option>{categories.map(category => <option key={category.id} value={category.id}>{category.label}</option>)}</select>
            <select aria-label="검토 상태 필터" className="h-9 rounded-md border bg-background px-2 text-sm" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="all">전체 상태</option>{(["draft", "in_review", "changes_requested", "published"] as const).map(status => <option key={status} value={status}>{statusLabel[status]}</option>)}</select>
          </div>
          {filtered.length === 0 ? <p className="p-12 text-center text-sm text-muted-foreground">조건에 맞는 레퍼런스가 없습니다.</p> : <div className="max-h-[740px] divide-y overflow-y-auto">{filtered.map(video => <button key={video.id} type="button" onClick={() => { setDraft({ ...video }); setPrefillSource(null); setReviewNoteInput(""); setPlaybackConfirmed(false); setError(""); setNotice(""); }} className={`flex w-full items-center gap-3 p-3 text-left transition-colors hover:bg-muted/50 ${draft?.id === video.id ? "bg-muted/70" : ""}`}>
            <div className="relative size-16 shrink-0 overflow-hidden rounded-lg bg-muted">{video.poster ? <ReferenceThumbnail src={video.poster} alt="" className="size-full object-cover" /> : <ImagePlusIcon className="m-5 size-6 text-muted-foreground" />}</div>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{video.brand}</p><p className="truncate text-xs text-muted-foreground">{video.product}</p><p className="mt-1 text-xs text-muted-foreground">{categoryName(video.categoryId)} · 순서 {video.order}</p></div>
            <span className={`shrink-0 rounded-full px-2 py-1 text-xs ${video.reviewStatus === "published" ? "bg-emerald-50 text-emerald-800" : video.reviewStatus === "in_review" ? "bg-blue-50 text-blue-800" : video.reviewStatus === "changes_requested" ? "bg-amber-50 text-amber-800" : "bg-muted text-muted-foreground"}`}>{statusLabel[video.reviewStatus]}</span>
          </button>)}</div>}
        </section>

        <section className="rounded-2xl border bg-card p-4 sm:p-6 lg:sticky lg:top-4">
          {!draft ? <div className="py-24 text-center"><ImagePlusIcon className="mx-auto size-8 text-muted-foreground/60" /><p className="mt-3 text-sm font-medium">레퍼런스를 선택하세요</p><p className="mt-1 text-xs text-muted-foreground">왼쪽 목록을 누르거나 새 레퍼런스를 추가할 수 있습니다.</p></div> : <form onSubmit={event => { event.preventDefault(); void runAction(draft, "save"); }} className="space-y-4">
            {prefillSource && <div className="rounded-lg border bg-muted/40 px-3 py-2 text-sm"><p className="font-medium">{prefillSource}에서 가져온 입력값</p><p className="mt-0.5 text-xs text-muted-foreground">아직 저장되지 않았습니다. 카테고리와 미디어를 확인하고 아래에서 저장해 주세요.</p></div>}
            <div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold">{draft.id ? "레퍼런스 편집" : "새 레퍼런스"}</h2><p className="mt-0.5 text-xs text-muted-foreground">{draft.reviewStatus === "published" ? "공개 중인 항목은 비공개로 전환한 뒤 수정할 수 있습니다." : draft.reviewStatus === "in_review" ? "검토 중에는 수정할 수 없습니다. 수정 요청 또는 공개 발행을 선택해 주세요." : "초안은 비공개로 저장됩니다. 검토 요청 후 영상 재생을 확인하고 공개할 수 있습니다."}</p></div><span className="shrink-0 rounded-full bg-muted px-2 py-1 text-xs">{statusLabel[draft.reviewStatus]}</span></div>
            {draft.reviewNote && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"><p className="font-medium">수정 요청</p><p className="mt-1 whitespace-pre-wrap">{draft.reviewNote}</p>{draft.reviewedAt && <p className="mt-1 text-xs">{new Date(draft.reviewedAt).toLocaleString("ko-KR")}</p>}</div>}
            <fieldset disabled={locked || busy || Boolean(uploading)} className="space-y-4 disabled:opacity-70">
            <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="ref-category">카테고리 *</Label><select id="ref-category" required className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={draft.categoryId || ""} onChange={event => setField("categoryId", Number(event.target.value))}><option value="" disabled>선택</option>{categories.map(category => <option key={category.id} value={category.id}>{category.label}{category.visible ? "" : " (비공개)"}</option>)}</select></div><div className="space-y-1.5"><Label htmlFor="ref-order">표시 순서</Label><Input id="ref-order" type="number" min={0} max={1000000} value={draft.order} onChange={event => setField("order", Number(event.target.value))} /></div></div>
            <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="ref-brand">브랜드 *</Label><Input id="ref-brand" maxLength={120} required value={draft.brand} onChange={event => setField("brand", event.target.value)} /></div><div className="space-y-1.5"><Label htmlFor="ref-product">제품·캠페인 *</Label><Input id="ref-product" maxLength={300} required value={draft.product} onChange={event => setField("product", event.target.value)} /></div></div>
            <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="ref-group">분야</Label><Input id="ref-group" value={draft.g} onChange={event => setField("g", event.target.value)} placeholder="예: 뷰티" /></div><div className="space-y-1.5"><Label htmlFor="ref-cat">유형</Label><Input id="ref-cat" value={draft.cat} onChange={event => setField("cat", event.target.value)} placeholder="예: 숏폼" /></div></div>
            <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="ref-views">조회수 표시</Label><Input id="ref-views" value={draft.views} onChange={event => setField("views", event.target.value)} placeholder="예: 12.3만" /></div><div className="space-y-1.5"><Label htmlFor="ref-er">참여율 표시</Label><Input id="ref-er" value={draft.er} onChange={event => setField("er", event.target.value)} placeholder="예: 4.2%" /></div></div>
            <div className="space-y-1.5"><Label htmlFor="ref-source-url">게시물 원본 URL</Label><Input id="ref-source-url" type="url" value={draft.sourceUrl} onChange={event => setField("sourceUrl", event.target.value)} placeholder="https://www.instagram.com/reel/..." /><p className="text-xs text-muted-foreground">캠페인에 기록된 게시물 링크입니다. 아래 재생 영상 URL과 별도로 저장됩니다.</p>{draft.sourceUrl && <a href={draft.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs underline underline-offset-2">게시물 원본 열기 <ExternalLinkIcon className="size-3" /></a>}</div>
            <details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">노출 설정</summary><div className="mt-3 grid gap-3 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="ref-featured">TOP 3 순위</Label><Input id="ref-featured" type="number" min={1} max={3} value={draft.featuredRank} onChange={event => setField("featuredRank", event.target.value)} placeholder="1~3" /></div><div className="space-y-1.5"><Label htmlFor="ref-score">영상 품질 점수</Label><Input id="ref-score" type="number" value={draft.q} onChange={event => setField("q", event.target.value)} /></div><div className="space-y-1.5 sm:col-span-2"><Label htmlFor="ref-short-video">그리드 저용량 영상 URL</Label><Input id="ref-short-video" value={draft.vs} onChange={event => setField("vs", event.target.value)} placeholder="선택 사항" /></div></div></details>
            <div className="space-y-2"><Label htmlFor="ref-poster">썸네일 URL</Label><div className="flex gap-2"><Input id="ref-poster" type="text" value={draft.poster} onChange={event => setField("poster", event.target.value)} placeholder="https://…" /><label className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-md border px-3 text-xs hover:bg-muted"><UploadIcon className="size-3.5" />{uploading === "poster" ? "업로드 중" : "사진 업로드"}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={Boolean(uploading)} onChange={event => { const file = event.target.files?.[0]; if (file) void uploadFile(file, "poster"); event.target.value = ""; }} /></label></div>{draft.poster && <ReferenceThumbnail src={draft.poster} alt="썸네일 미리보기" className="h-32 w-24 rounded-lg border object-cover" />}</div>
            <div className="space-y-2"><Label htmlFor="ref-video">영상 URL</Label><div className="flex gap-2"><Input id="ref-video" type="text" value={draft.v || draft.mp4} onChange={event => { setField("v", event.target.value); setField("mp4", event.target.value); }} placeholder="MP4 또는 WebM URL" /><label className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-md border px-3 text-xs hover:bg-muted"><UploadIcon className="size-3.5" />{uploading === "video" ? "업로드 중" : "영상 업로드"}<input type="file" accept="video/mp4,video/webm" className="sr-only" disabled={Boolean(uploading)} onChange={event => { const file = event.target.files?.[0]; if (file) void uploadFile(file, "video"); event.target.value = ""; }} /></label></div><p className="text-xs text-muted-foreground">초안은 미디어 없이 저장할 수 있습니다. 검토 요청에는 썸네일과 재생 가능한 영상 파일이 필요합니다.</p></div>
            </fieldset>
            {draft.v && <div className="space-y-2"><p className="text-sm font-medium">영상 미리보기</p><video key={draft.v} src={mediaUrl(draft.v)} poster={draft.poster ? mediaUrl(draft.poster) : undefined} controls playsInline preload="metadata" onPlay={() => setPlaybackConfirmed(true)} onError={() => setPlaybackConfirmed(false)} className="aspect-[9/16] max-h-80 w-full rounded-lg bg-black object-contain" /><p className="text-xs text-muted-foreground">{playbackConfirmed ? "이 화면에서 영상 재생을 확인했습니다." : "공개 전 영상을 재생해 확인해 주세요."}</p></div>}
            {draft.reviewStatus === "in_review" && <div className="space-y-1.5"><Label htmlFor="ref-review-note">수정 요청 사유</Label><textarea id="ref-review-note" maxLength={1000} value={reviewNoteInput} onChange={event => setReviewNoteInput(event.target.value)} placeholder="수정할 내용을 구체적으로 남겨 주세요." className="min-h-20 w-full rounded-md border bg-background px-3 py-2 text-sm" /></div>}
            {draft.submittedAt && <p className="text-xs text-muted-foreground">검토 요청 {new Date(draft.submittedAt).toLocaleString("ko-KR")}{draft.publishedAt && draft.reviewStatus === "published" ? ` · 공개 ${new Date(draft.publishedAt).toLocaleString("ko-KR")}` : ""}</p>}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4"><Button type="button" variant="outline" onClick={() => setDraft(null)}>닫기</Button><div className="flex flex-wrap gap-2">{!locked && <Button disabled={busy || Boolean(uploading)}>{busy ? "처리 중…" : "초안 저장"}</Button>}{draft.id && !locked && <Button type="button" variant="outline" disabled={busy || Boolean(uploading)} onClick={() => void runAction(draft, "submit")}>검토 요청</Button>}{draft.id && draft.reviewStatus === "in_review" && <><Button type="button" variant="outline" disabled={busy || !reviewNoteInput.trim()} onClick={() => void runAction(draft, "request_changes")}>수정 요청</Button><Button type="button" disabled={busy || !playbackConfirmed} onClick={() => { if (window.confirm("이 레퍼런스를 공개 페이지에 발행할까요?")) void runAction(draft, "publish"); }}>공개 발행</Button></>}{draft.id && draft.reviewStatus === "published" && <Button type="button" variant="outline" disabled={busy} onClick={() => void runAction(draft, "unpublish")}>비공개로 전환</Button>}</div></div>
          </form>}
        </section>
      </div>
    </>}
  </div>;
}
