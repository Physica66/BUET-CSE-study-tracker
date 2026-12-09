import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { fetchSingleVideoMeta, parseYouTubeUrl } from "@/lib/youtube";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ topicId: string }> }
) {
  try {
    const { topicId } = await context.params;
    const db = getDb();
    const classes = db
      .prepare(
        `SELECT * FROM topic_youtube_classes
         WHERE topic_id = ?
         ORDER BY
           CASE WHEN playlist_id IS NULL THEN 1 ELSE 0 END,
           playlist_id ASC,
           COALESCE(position_index, 999999) ASC,
           id ASC`
      )
      .all(Number(topicId));

    return NextResponse.json({ classes });
  } catch (err) {
    console.error("GET /api/topics/[topicId]/youtube-classes error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list YouTube classes" },
      { status: 500 }
    );
  }
}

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
    const rawUrl = String(body.youtube_url || "").trim();
    if (!rawUrl) {
      return NextResponse.json({ error: "youtube_url is required" }, { status: 400 });
    }

    const parsed = parseYouTubeUrl(rawUrl);
    let title = String(body.title || "").trim();
    let channelName = body.channel_name ? String(body.channel_name).trim() : null;

    if ((!title || !channelName) && parsed.videoId) {
      const meta = await fetchSingleVideoMeta(parsed.canonicalUrl);
      if (!title && meta.title) title = meta.title;
      if (!channelName && meta.channelName) channelName = meta.channelName;
    }

    if (!title) {
      title = parsed.videoId ? `YouTube Lecture (${parsed.videoId})` : "YouTube Class";
    }

    const sourceType =
      body.source_type === "suggested" || body.source_type === "playlist"
        ? body.source_type
        : "manual";

    const res = db
      .prepare(
        `INSERT INTO topic_youtube_classes (
          course_id, topic_id, title, youtube_url, video_id, channel_name,
          playlist_id, playlist_title, position_index, source_type, student_notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        topic.course_id,
        tid,
        title,
        parsed.canonicalUrl,
        parsed.videoId,
        channelName,
        body.playlist_id ? String(body.playlist_id) : parsed.playlistId,
        body.playlist_title ? String(body.playlist_title) : null,
        body.position_index ? Number(body.position_index) : null,
        sourceType,
        String(body.student_notes || "").trim()
      );

    const created = db
      .prepare("SELECT * FROM topic_youtube_classes WHERE id = ?")
      .get(Number(res.lastInsertRowid));

    return NextResponse.json({ item: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/topics/[topicId]/youtube-classes error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save YouTube class" },
      { status: 500 }
    );
  }
}
