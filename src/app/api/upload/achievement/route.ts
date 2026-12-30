import { NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { auth } from "@/lib/auth";
import { ACHIEVEMENT_FILE_TYPES, MAX_VIDEO_BYTES } from "@/lib/achievements";
import { overQuota, storageUsed } from "@/lib/storage";

/**
 * Issues a short-lived token so the browser can upload a certificate, slide deck
 * or photo straight to Vercel Blob (large files never pass through this server).
 * Uploads are limited to the signed-in user's own achievements folder.
 */
export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json()) as HandleUploadBody;
  try {
    const result = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        if (!pathname.startsWith(`${userId}/achievements/`)) throw new Error("Invalid path");
        // The browser says how big the file is; the real size is checked again when the achievement is saved
        let size = 0;
        try { size = Number(JSON.parse(clientPayload ?? "{}").size) || 0; } catch { /* no size given */ }
        if (overQuota(await storageUsed(userId), size)) throw new Error("quota");
        return {
          allowedContentTypes: Object.keys(ACHIEVEMENT_FILE_TYPES),
          // Per-type limits (50 MB, 100 MB for video) are checked again when the achievement is saved.
          maximumSizeInBytes: MAX_VIDEO_BYTES,
          addRandomSuffix: true,
          cacheControlMaxAge: 31536000,
        };
      },
    });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
