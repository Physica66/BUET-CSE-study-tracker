import { NextRequest, NextResponse } from "next/server";
import { getDb, getSetting } from "@/lib/db";
import { runGenerateRecallCards, toGeminiErrorResponse } from "@/lib/gemini";
import type { Course, Material, Topic } from "@/lib/types";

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

    const includeSenior = getSetting("include_senior_archive_in_ai") === "1";
    const topicMaterials = db
      .prepare(
        `SELECT * FROM materials
         WHERE topic_id = ?
           ${includeSenior ? "" : "AND COALESCE(source_scope, 'current_batch') = 'current_batch'"}
         ORDER BY created_at DESC`
      )
      .all(tid) as unknown as Material[];

    const existingFronts = (
      db
        .prepare("SELECT front FROM recall_cards WHERE topic_id = ?")
        .all(tid) as Array<{ front: string }>
    ).map((r) => r.front);

    const generated = await runGenerateRecallCards(course, topic, topicMaterials, existingFronts);

    const insert = db.prepare(
      `INSERT INTO recall_cards (course_id, topic_id, front, back, source_type, last_rating, interval_days, review_count, next_review_at)
       VALUES (?, ?, ?, ?, 'ai_generated', 'new', 0, 0, datetime('now'))`
    );

    let insertedCount = 0;
    for (const c of generated) {
      if (!c.front?.trim() || !c.back?.trim()) continue;
      insert.run(topic.course_id, tid, c.front.trim(), c.back.trim());
      insertedCount++;
    }

    const cards = db
      .prepare("SELECT * FROM recall_cards WHERE topic_id = ? ORDER BY next_review_at ASC, id ASC")
      .all(tid);

    return NextResponse.json({ ok: true, insertedCount, cards }, { status: 201 });
  } catch (err) {
    console.error("POST /api/topics/[topicId]/recall-cards/generate error:", err);
    return toGeminiErrorResponse(err, "Failed to generate recall cards");
  }
}
