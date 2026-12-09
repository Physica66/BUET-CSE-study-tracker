import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { parseYouTubeUrl } from "@/lib/youtube";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ topicId: string }> }
) {
  try {
    const { topicId } = await context.params;
    const tid = Number(topicId);
    const db = getDb();

    const topic = db
      .prepare("SELECT id, course_id FROM topics WHERE id = ?")
      .get(tid) as { id: number; course_id: number } | undefined;

    if (!topic) {
      return NextResponse.json({ error: "Topic not found" }, { status: 404 });
    }

    const body = await req.json();
    const playlistId = body.playlist_id ? String(body.playlist_id) : null;
    const playlistTitle = body.playlist_title ? String(body.playlist_title).trim() : null;
    const items = Array.isArray(body.items) ? body.items : [];

    if (items.length === 0) {
      return NextResponse.json({ error: "No playlist items provided" }, { status: 400 });
    }

    // Deduplicate existing video_ids in this topic
    const existingRows = db
      .prepare("SELECT video_id FROM topic_youtube_classes WHERE topic_id = ? AND video_id IS NOT NULL")
      .all(tid) as Array<{ video_id: string }>;
    const existingVideoIds = new Set(existingRows.map((r) => r.video_id));

    const insert = db.prepare(`
      INSERT INTO topic_youtube_classes (
        course_id, topic_id, title, youtube_url, video_id, channel_name,
        playlist_id, playlist_title, position_index, source_type, student_notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'playlist', '')
    `);

    let insertedCount = 0;
    let skippedCount = 0;

    for (let i = 0; i < items.length; i++) {
      const raw = items[i] as Record<string, unknown>;
      const rawUrl = String(raw.youtube_url || "").trim();
      const parsed = parseYouTubeUrl(rawUrl);
      const vid = raw.video_id ? String(raw.video_id) : parsed.videoId;

      if (vid && existingVideoIds.has(vid)) {
        skippedCount++;
        continue;
      }

      const title = String(raw.title || `Lecture ${i + 1}`).trim();
      const channelName = raw.channel_name ? String(raw.channel_name).trim() : null;
      const posIndex =
        typeof raw.position_index === "number" ? raw.position_index : i + 1;

      insert.run(
        topic.course_id,
        tid,
        title,
        parsed.canonicalUrl || rawUrl,
        vid || null,
        channelName,
        playlistId || parsed.playlistId,
        playlistTitle,
        posIndex
      );

      if (vid) existingVideoIds.add(vid);
      insertedCount++;
    }

    return NextResponse.json(
      { ok: true, insertedCount, skippedCount },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/topics/[topicId]/youtube-classes/bulk error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to import playlist items" },
      { status: 500 }
    );
  }
}
