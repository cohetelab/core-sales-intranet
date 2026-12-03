import type { Campaign, CampaignCreator } from "@/lib/campaign-store";
import type { Influencer } from "@/lib/influencer-data";

export type ReferencePrefill = {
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
};

function samePostUrl(left: string, right: string) {
  try {
    const a = new URL(left);
    const b = new URL(right);
    return a.hostname.toLowerCase() === b.hostname.toLowerCase()
      && a.pathname.replace(/\/$/, "") === b.pathname.replace(/\/$/, "");
  } catch { return false; }
}

function directVideoUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && /\.(mp4|webm)$/i.test(url.pathname) ? value : "";
  } catch { return ""; }
}

export function referencePrefill(campaign: Campaign, creator?: CampaignCreator, influencer?: Influencer): ReferencePrefill {
  const sourceUrl = creator?.uploadUrl?.trim() ?? "";
  const mediaUrl = directVideoUrl(creator?.videoUrl?.trim() ?? "");
  const thumbnail = influencer?.recentPosts?.find(post => samePostUrl(post.url, sourceUrl))?.thumbnailUrl ?? "";
  const views = creator?.views ?? 0;
  const interactions = (creator?.likes ?? 0) + (creator?.comments ?? 0);
  return {
    brand: campaign.brand.trim(),
    product: campaign.brief?.product?.trim() || campaign.name.trim(),
    g: influencer?.category?.[0] ?? "",
    cat: campaign.campaignType === "shortform" ? "숏폼 제작" : "인플루언서 마케팅",
    views: views > 0 ? views.toLocaleString("ko-KR") : "",
    er: views > 0 ? `${(interactions / views * 100).toFixed(2)}%` : "",
    poster: /^https:\/\//.test(thumbnail) ? thumbnail : "",
    v: mediaUrl,
    mp4: mediaUrl,
    sourceUrl: /^https:\/\//.test(sourceUrl) ? sourceUrl : "",
  };
}
