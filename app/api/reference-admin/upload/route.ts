import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";

import { adminAuthenticated, sameOrigin } from "@/lib/share-auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return Response.json({ error: "업로드 저장소가 연결되지 않았습니다." }, { status: 503 });
  try {
    const body = await request.json() as HandleUploadBody;
    if (body.type === "blob.generate-client-token") {
      if (!sameOrigin(request)) return Response.json({ error: "요청 출처를 확인할 수 없습니다." }, { status: 403 });
      if (!await adminAuthenticated()) return Response.json({ error: "관리자 로그인이 필요합니다." }, { status: 401 });
    }
    const result = await handleUpload({
      body, request,
      onBeforeGenerateToken: async () => ({
        allowedContentTypes: ["video/mp4", "video/webm", "image/jpeg", "image/png", "image/webp"],
        maximumSizeInBytes: 250 * 1024 * 1024,
        addRandomSuffix: true,
      }),
      onUploadCompleted: async () => {},
    });
    return Response.json(result);
  } catch (error) {
    console.error("reference-admin upload failed", error);
    return Response.json({ error: "파일 업로드를 시작하지 못했습니다." }, { status: 400 });
  }
}
