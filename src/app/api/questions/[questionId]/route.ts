import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ questionId: string }> }
) {
  try {
    const { questionId } = await context.params;
    const id = Number(questionId);
    const db = getDb();
    const body = await req.json();

    const existing = db
      .prepare("SELECT * FROM questions WHERE id = ?")
      .get(id) as
      | { id: number; status: string; solve_count: number; topic_id: number | null }
      | undefined;

    if (!existing) {
      return NextResponse.json({ error: "Question not found" }, { status: 404 });
    }

    const updates: string[] = [];
    const values: Array<string | number | null> = [];

    if ("topic_id" in body) {
      updates.push("topic_id = ?");
      values.push(body.topic_id ? Number(body.topic_id) : null);
    }
    if ("year" in body) {
      updates.push("year = ?");
      values.push(Number(body.year));
    }
    if ("term_label" in body) {
      updates.push("term_label = ?");
      values.push(String(body.term_label));
    }
    if ("source_course_code" in body) {
      updates.push("source_course_code = ?");
      values.push(String(body.source_course_code));
    }
    if ("section_set" in body) {
      updates.push("section_set = ?");
      values.push(String(body.section_set));
    }
    if ("question_part" in body) {
      updates.push("question_part = ?");
      values.push(String(body.question_part));
    }
    if ("marks" in body) {
      updates.push("marks = ?");
      values.push(Number(body.marks));
    }
    if ("statement" in body) {
      updates.push("statement = ?");
      values.push(String(body.statement));
    }
    if ("difficulty" in body) {
      updates.push("difficulty = ?");
      values.push(String(body.difficulty));
    }
    if ("solution_notes" in body) {
      updates.push("solution_notes = ?");
      values.push(String(body.solution_notes));
    }
    if ("status" in body) {
      const nextStatus = String(body.status);
      updates.push("status = ?");
      values.push(nextStatus);
      if (nextStatus === "solved" && existing.status !== "solved") {
        updates.push("solve_count = solve_count + 1");
        updates.push("last_solved_at = datetime('now')");
      }
    }
    if (body.increment_solve === true) {
      updates.push("solve_count = solve_count + 1");
      updates.push("last_solved_at = datetime('now')");
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: "No valid fields to update" }, { status: 400 });
    }

    values.push(id);
    db.prepare(`UPDATE questions SET ${updates.join(", ")} WHERE id = ?`).run(...values);

    const updated = db
      .prepare(
        `SELECT q.*, t.title AS topic_title
         FROM questions q
         LEFT JOIN topics t ON t.id = q.topic_id
         WHERE q.id = ?`
      )
      .get(id) as { topic_id: number | null; status: string };

    if (updated?.topic_id && updated.status === "solved") {
      db.prepare("UPDATE topics SET stage_qbank_solved = 1, updated_at = datetime('now') WHERE id = ?").run(
        updated.topic_id
      );
    }

    return NextResponse.json({ question: updated });
  } catch (err) {
    console.error("PATCH /api/questions/[questionId] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update question" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ questionId: string }> }
) {
  try {
    const { questionId } = await context.params;
    const db = getDb();
    db.prepare("DELETE FROM questions WHERE id = ?").run(Number(questionId));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/questions/[questionId] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete question" },
      { status: 500 }
    );
  }
}
