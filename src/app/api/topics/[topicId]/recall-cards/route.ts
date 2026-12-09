import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ topicId: string }> }
) {
  try {
    const { topicId } = await context.params;
    const db = getDb();
    const cards = db
      .prepare("SELECT * FROM recall_cards WHERE topic_id = ? ORDER BY next_review_at ASC, id ASC")
      .all(Number(topicId));
    return NextResponse.json({ cards });
  } catch (err) {
    console.error("GET /api/topics/[topicId]/recall-cards error:", err);
    return NextResponse.json({ error: "Failed to load recall cards" }, { status: 500 });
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
    const front = String(body.front || "").trim();
    const back = String(body.back || "").trim();
    if (!front || !back) {
      return NextResponse.json({ error: "front and back are required" }, { status: 400 });
    }

    const res = db
      .prepare(
        `INSERT INTO recall_cards (course_id, topic_id, front, back, source_type, last_rating, interval_days, review_count, next_review_at)
         VALUES (?, ?, ?, ?, 'manual', 'new', 0, 0, datetime('now'))`
      )
      .run(topic.course_id, tid, front, back);

    const card = db
      .prepare("SELECT * FROM recall_cards WHERE id = ?")
      .get(Number(res.lastInsertRowid));

    return NextResponse.json({ card }, { status: 201 });
  } catch (err) {
    console.error("POST /api/topics/[topicId]/recall-cards error:", err);
    return NextResponse.json({ error: "Failed to create recall card" }, { status: 500 });
  }
}
