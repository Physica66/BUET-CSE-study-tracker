import { NextRequest, NextResponse } from "next/server";
import { previewYouTubePlaylist } from "@/lib/youtube";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const url = String(body.url || "").trim();
    if (!url) {
      return NextResponse.json({ error: "url is required" }, { status: 400 });
    }

    const preview = await previewYouTubePlaylist(url);
    return NextResponse.json(preview);
  } catch (err) {
    console.error("POST /api/topics/[topicId]/youtube-classes/preview-playlist error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to preview playlist" },
      { status: 500 }
    );
  }
}
