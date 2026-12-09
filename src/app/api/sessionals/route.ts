import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const body = await req.json();
    const {
      course_id,
      kind = "offline",
      title,
      description = "",
      due_date = null,
      status = "todo",
      weight_marks = null,
      linked_topic_id = null,
    } = body;

    if (!course_id || !title) {
      return NextResponse.json({ error: "course_id and title are required" }, { status: 400 });
    }

    const res = db
      .prepare(
        `INSERT INTO sessional_items (
          course_id, kind, title, description, due_date, status, weight_marks, linked_topic_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        Number(course_id),
        String(kind),
        String(title).trim(),
        String(description).trim(),
        due_date ? String(due_date) : null,
        String(status),
        weight_marks !== null && weight_marks !== "" ? Number(weight_marks) : null,
        linked_topic_id ? Number(linked_topic_id) : null
      );

    const created = db
      .prepare(
        `SELECT s.*, c.code AS course_code, c.title AS course_title, c.color AS course_color
         FROM sessional_items s
         JOIN courses c ON c.id = s.course_id
         WHERE s.id = ?`
      )
      .get(Number(res.lastInsertRowid));

    return NextResponse.json({ item: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/sessionals error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create sessional item" },
      { status: 500 }
    );
  }
}
