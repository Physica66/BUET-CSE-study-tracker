import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { runFeynmanEvaluation, toGeminiErrorResponse } from "@/lib/gemini";
import type { Course, FeynmanFeedback, Material, Topic } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ topicId: string }> }
) {
  try {
    const { topicId } = await context.params;
    const db = getDb();
    const rows = db
      .prepare("SELECT * FROM feynman_checks WHERE topic_id = ? ORDER BY id DESC LIMIT 10")
      .all(Number(topicId)) as Array<{
      id: number;
      course_id: number;
      topic_id: number;
      student_explanation: string;
      score: number;
      feedback_json: string;
      created_at: string;
    }>;

    const checks = rows.map((r) => ({
      id: r.id,
      course_id: r.course_id,
      topic_id: r.topic_id,
      student_explanation: r.student_explanation,
      score: r.score,
      feedback: JSON.parse(r.feedback_json) as FeynmanFeedback,
      created_at: r.created_at,
    }));

    return NextResponse.json({ checks });
  } catch (err) {
    console.error("GET /api/topics/[topicId]/feynman error:", err);
    return NextResponse.json({ error: "Failed to load Feynman checks" }, { status: 500 });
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
    const body = await req.json();

    const explanation = String(body.explanation || "").trim();
    if (!explanation) {
      return NextResponse.json(
        { error: "Please write your Feynman explanation first." },
        { status: 400 }
      );
    }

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

    const feedback = await runFeynmanEvaluation(course, topic, explanation, topicMaterials);

    const res = db
      .prepare(
        `INSERT INTO feynman_checks (course_id, topic_id, student_explanation, score, feedback_json)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(
        topic.course_id,
        tid,
        explanation,
        Math.max(0, Math.min(100, Math.round(feedback.clarity_score || 0))),
        JSON.stringify(feedback)
      );

    return NextResponse.json(
      {
        check: {
          id: Number(res.lastInsertRowid),
          course_id: topic.course_id,
          topic_id: tid,
          student_explanation: explanation,
          score: feedback.clarity_score,
          feedback,
          created_at: new Date().toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/topics/[topicId]/feynman error:", err);
    return toGeminiErrorResponse(err, "Feynman check failed");
  }
}
