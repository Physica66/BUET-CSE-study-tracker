import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import type { TutorExpression, TutorMasteryStage, TutorTargetExamMode } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ sessionId: string }> }
) {
  try {
    const { sessionId } = await context.params;
    const sid = Number(sessionId);
    const db = getDb();

    const sRow = db
      .prepare(
        `SELECT s.*, t.title AS topic_title
         FROM course_tutor_sessions s
         LEFT JOIN topics t ON t.id = s.topic_id
         WHERE s.id = ?`
      )
      .get(sid) as
      | {
          id: number;
          course_id: number;
          topic_id: number | null;
          topic_title: string | null;
          title: string;
          mastery_stage: TutorMasteryStage;
          target_exam_mode: TutorTargetExamMode;
          selected_material_ids_json: string;
          last_interaction_id: string | null;
          created_at: string;
          updated_at: string;
        }
      | undefined;

    if (!sRow) {
      return NextResponse.json({ error: "Tutor session not found" }, { status: 404 });
    }

    const msgRows = db
      .prepare("SELECT * FROM course_tutor_messages WHERE session_id = ? ORDER BY id ASC")
      .all(sid) as Array<{
      id: number;
      session_id: number;
      role: "user" | "assistant";
      content: string;
      referenced_slides: string;
      tutor_expression: TutorExpression;
      tutor_gesture: string;
      created_at: string;
    }>;

    return NextResponse.json({
      session: {
        id: sRow.id,
        course_id: sRow.course_id,
        topic_id: sRow.topic_id,
        topic_title: sRow.topic_title,
        title: sRow.title,
        mastery_stage: sRow.mastery_stage,
        target_exam_mode: sRow.target_exam_mode,
        selected_material_ids: JSON.parse(sRow.selected_material_ids_json || "[]") as number[],
        last_interaction_id: sRow.last_interaction_id,
        created_at: sRow.created_at,
        updated_at: sRow.updated_at,
      },
      messages: msgRows.map((m) => ({
        id: m.id,
        session_id: m.session_id,
        role: m.role,
        content: m.content,
        referenced_slides: JSON.parse(m.referenced_slides || "[]") as string[],
        tutor_expression: m.tutor_expression || "explaining",
        tutor_gesture: m.tutor_gesture || "open_hands",
        created_at: m.created_at,
      })),
    });
  } catch (err) {
    console.error("GET /api/tutor/sessions/[sessionId] error:", err);
    return NextResponse.json({ error: "Failed to load tutor session" }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ sessionId: string }> }
) {
  try {
    const { sessionId } = await context.params;
    const sid = Number(sessionId);
    const db = getDb();
    const body = await req.json();

    const updates: string[] = [];
    const vals: Array<string | number | null> = [];

    if ("title" in body) {
      updates.push("title = ?");
      vals.push(String(body.title).trim());
    }
    if ("topic_id" in body) {
      updates.push("topic_id = ?");
      vals.push(body.topic_id ? Number(body.topic_id) : null);
    }
    if (
      "mastery_stage" in body &&
      ["beginner", "intermediate", "advanced", "exam_drill"].includes(body.mastery_stage)
    ) {
      updates.push("mastery_stage = ?");
      vals.push(String(body.mastery_stage));
    }
    if (
      "target_exam_mode" in body &&
      ["all", "term_final", "ct", "lab_quiz"].includes(body.target_exam_mode)
    ) {
      updates.push("target_exam_mode = ?");
      vals.push(String(body.target_exam_mode));
    }
    if (Array.isArray(body.selected_material_ids)) {
      updates.push("selected_material_ids_json = ?");
      vals.push(JSON.stringify(body.selected_material_ids.map(Number)));
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: "No valid fields" }, { status: 400 });
    }

    updates.push("updated_at = datetime('now')");
    vals.push(sid);
    db.prepare(`UPDATE course_tutor_sessions SET ${updates.join(", ")} WHERE id = ?`).run(...vals);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("PATCH /api/tutor/sessions/[sessionId] error:", err);
    return NextResponse.json({ error: "Failed to update session" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ sessionId: string }> }
) {
  try {
    const { sessionId } = await context.params;
    const db = getDb();
    db.prepare("DELETE FROM course_tutor_sessions WHERE id = ?").run(Number(sessionId));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/tutor/sessions/[sessionId] error:", err);
    return NextResponse.json({ error: "Failed to delete session" }, { status: 500 });
  }
}
