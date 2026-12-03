"use client";

import Link from "next/link";
import { ArrowUpRightIcon, FilmIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { Campaign } from "@/lib/campaign-store";
import type { Influencer } from "@/lib/influencer-data";

export function ReferenceTab({ campaign, influencerById }: { campaign: Campaign; influencerById: Map<string, Influencer> }) {
  const href = (creatorId?: string) => `/references/manage?${new URLSearchParams({ campaignId: campaign.id, ...(creatorId ? { creatorId } : {}) })}`;
  const published = campaign.creators.filter(creator => /^https:\/\//.test(creator.uploadUrl.trim()));

  return <section className="space-y-5 rounded-2xl border bg-card p-5 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="max-w-2xl">
        <h2 className="text-base font-semibold">레퍼런스 등록</h2>
        <p className="mt-1 text-sm text-muted-foreground">캠페인 결과를 레퍼런스 등록 폼으로 가져옵니다. 브랜드, 제품, 게시물 링크와 입력된 성과를 채우며 공개 여부는 관리자가 결정합니다.</p>
      </div>
      <Button asChild variant="outline" size="sm"><Link href={href()}>캠페인 정보로 시작 <ArrowUpRightIcon className="size-3.5" /></Link></Button>
    </div>

    {published.length ? <div className="divide-y rounded-xl border">
      {published.map(creator => {
        const influencer = influencerById.get(creator.influencerId);
        return <div key={creator.influencerId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">{influencer ? `@${influencer.handle}` : creator.influencerId}</p>
            <a href={creator.uploadUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex max-w-full items-center gap-1 truncate text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground">게시물 원본 <ArrowUpRightIcon className="size-3" /></a>
            <p className="mt-1 text-xs text-muted-foreground">조회 {creator.views.toLocaleString("ko-KR")} · 좋아요 {creator.likes.toLocaleString("ko-KR")} · 댓글 {creator.comments.toLocaleString("ko-KR")}</p>
          </div>
          <Button asChild size="sm"><Link href={href(creator.influencerId)}>등록 폼 채우기 <ArrowUpRightIcon className="size-3.5" /></Link></Button>
        </div>;
      })}
    </div> : <div className="flex items-start gap-3 rounded-xl border border-dashed p-5 text-sm text-muted-foreground"><FilmIcon className="mt-0.5 size-4 shrink-0" /><p>입력된 게시물 링크가 없습니다. 진행사항에서 결과 링크를 입력하면 크리에이터별 등록 폼을 만들 수 있습니다. 숏폼 제작은 위 버튼으로 캠페인 정보부터 채울 수 있습니다.</p></div>}
    <p className="text-xs text-muted-foreground">캠페인 정보는 현재 브라우저에 저장됩니다. 같은 브라우저에서 관리 페이지를 열어야 가져올 수 있습니다. 게시물 링크는 영상 파일 URL과 달라서 영상과 썸네일을 별도로 확인해 주세요.</p>
  </section>;
}
