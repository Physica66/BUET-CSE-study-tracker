import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { runYouTubeSuggestions, toGeminiErrorResponse } from "@/lib/gemini";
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

    const course = db
      .prepare("SELECT * FROM courses WHERE id = ?")
      .get(topic.course_id) as unknown as Course;

    const topicMaterials = db
      .prepare("SELECT * FROM materials WHERE topic_id = ? ORDER BY created_at DESC")
      .all(tid) as unknown as Material[];

    const existingClasses = db
      .prepare("SELECT * FROM topic_youtube_classes WHERE topic_id = ?")
      .all(tid) as unknown as TopicYoutubeClass[];

    const result = await runYouTubeSuggestions(
      course,
      topic,
      topicMaterials,
      existingClasses
    );

    return NextResponse.json({ result });
  } catch (err) {
    console.error("POST /api/topics/[topicId]/youtube-suggestions error:", err);
    return toGeminiErrorResponse(err, "Failed to suggest YouTube classes");
  }
}
