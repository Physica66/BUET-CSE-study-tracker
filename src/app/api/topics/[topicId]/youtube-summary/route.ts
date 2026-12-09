import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { runYouTubeSummary, toGeminiErrorResponse } from "@/lib/gemini";
import type { Course, Material, Topic, TopicYoutubeClass } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ topicId: string }> }
) {
  try {
    const { topicId } = await context.params;
    const tid = Number(topicId);
    const db = getDb();

    const topic = db
      .prepare("SELECT * FROM topics WHERE id = ?")
      .get(tid) as unknown as Topic | undefined;

    if (!topic) {
      return NextResponse.json({ error: "Topic not found" }, { status: 404 });
    }

    const completedClasses = db
      .prepare(
        `SELECT * FROM topic_youtube_classes
         WHERE topic_id = ? AND completed = 1
         ORDER BY
           CASE WHEN playlist_id IS NULL THEN 1 ELSE 0 END,
           playlist_id ASC,
           COALESCE(position_index, 999999) ASC,
           id ASC`
      )
      .all(tid) as unknown as TopicYoutubeClass[];

    if (completedClasses.length === 0) {
      return NextResponse.json(
        { error: "Mark at least one YouTube class as completed before generating summary notes." },
        { status: 400 }
      );
    }

    const course = db
      .prepare("SELECT * FROM courses WHERE id = ?")
      .get(topic.course_id) as unknown as Course;

    const topicMaterials = db
      .prepare("SELECT * FROM materials WHERE topic_id = ? ORDER BY created_at DESC")
      .all(tid) as unknown as Material[];

    const summaryNotes = await runYouTubeSummary(
      course,
      topic,
      completedClasses,
      topicMaterials
    );

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE topics
       SET youtube_summary_notes = ?, youtube_summary_updated_at = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(summaryNotes, now, tid);

    return NextResponse.json({
      youtube_summary_notes: summaryNotes,
      youtube_summary_updated_at: now,
      completed_count: completedClasses.length,
    });
  } catch (err) {
    console.error("POST /api/topics/[topicId]/youtube-summary error:", err);
    return toGeminiErrorResponse(err, "Failed to generate summary notes");
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ topicId: string }> }
) {
  try {
    const { topicId } = await context.params;
    const tid = Number(topicId);
    const db = getDb();
    const body = await req.json();

    const notes = String(body.youtube_summary_notes ?? "");
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE topics
       SET youtube_summary_notes = ?, youtube_summary_updated_at = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(notes, now, tid);

    return NextResponse.json({
      youtube_summary_notes: notes,
      youtube_summary_updated_at: now,
    });
  } catch (err) {
    console.error("PATCH /api/topics/[topicId]/youtube-summary error:", err);
    return toGeminiErrorResponse(err, "Failed to save summary notes");
  }
}
