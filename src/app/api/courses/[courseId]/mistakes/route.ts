import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ courseId: string }> }
) {
  try {
    const { courseId } = await context.params;
    const db = getDb();
    const mistakes = db
      .prepare(
        `SELECT m.*, t.title AS topic_title
         FROM mistake_graveyard m
         LEFT JOIN topics t ON t.id = m.topic_id
         WHERE m.course_id = ?
         ORDER BY CASE WHEN m.status = 'active' THEN 0 ELSE 1 END, COALESCE(m.next_review_at, m.created_at) ASC, m.id DESC`
      )
      .all(Number(courseId));
    return NextResponse.json({ mistakes });
  } catch (err) {
    console.error("GET /api/courses/[courseId]/mistakes error:", err);
    return NextResponse.json({ error: "Failed to load mistakes" }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ courseId: string }> }
) {
  try {
    const { courseId } = await context.params;
    const cid = Number(courseId);
    const db = getDb();
    const body = await req.json();

    const whatWentWrong = String(body.what_went_wrong || "").trim();
    if (!whatWentWrong) {
      return NextResponse.json({ error: "what_went_wrong is required" }, { status: 400 });
    }

    const res = db
      .prepare(
        `INSERT INTO mistake_graveyard (
          course_id, topic_id, question_id, source_label, mistake_type,
          what_went_wrong, correct_fix, prevention_rule, status, next_review_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', datetime('now'))`
      )
      .run(
        cid,
        body.topic_id ? Number(body.topic_id) : null,
        body.question_id ? Number(body.question_id) : null,
        String(body.source_label || "Practice / CT").trim(),
        String(body.mistake_type || "conceptual"),
        whatWentWrong,
        String(body.correct_fix || "").trim(),
        String(body.prevention_rule || "").trim()
      );

    const mistake = db
      .prepare(
        `SELECT m.*, t.title AS topic_title
         FROM mistake_graveyard m
         LEFT JOIN topics t ON t.id = m.topic_id
         WHERE m.id = ?`
      )
      .get(Number(res.lastInsertRowid));

    return NextResponse.json({ mistake }, { status: 201 });
  } catch (err) {
    console.error("POST /api/courses/[courseId]/mistakes error:", err);
    return NextResponse.json({ error: "Failed to log mistake" }, { status: 500 });
  }
}
