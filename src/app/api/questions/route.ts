import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const body = await req.json();

    const items: Array<Record<string, unknown>> = Array.isArray(body.questions)
      ? body.questions
      : [body];

    const insert = db.prepare(`
      INSERT INTO questions (
        course_id, topic_id, eval_type, year, term_label, source_course_code,
        section_set, question_part, marks, statement, difficulty,
        status, solve_count, solution_notes, material_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const createdIds: number[] = [];

    for (const q of items) {
      const courseId = Number(q.course_id || body.course_id);
      const statement = String(q.statement || "").trim();
      if (!courseId || !statement) continue;

      const year = Number(q.year) || new Date().getFullYear();
      const evalType =
        q.eval_type === "ct" || q.eval_type === "lab_quiz" ? String(q.eval_type) : "term_final";
      const status =
        q.status === "solved" || q.status === "resolve_before_exam"
          ? String(q.status)
          : "unsolved";
      const difficulty =
        q.difficulty === "easy" || q.difficulty === "hard"
          ? String(q.difficulty)
          : "medium";
      const solveCount = status === "solved" ? Math.max(1, Number(q.solve_count) || 1) : Number(q.solve_count) || 0;
      const topicId = q.topic_id ? Number(q.topic_id) : null;

      const res = insert.run(
        courseId,
        topicId,
        evalType,
        year,
        String(q.term_label || `${year - 1}-${String(year).slice(-2)}`),
        String(q.source_course_code || body.source_course_code || ""),
        String(q.section_set || "Section A"),
        String(q.question_part || "Q1(a)"),
        Number(q.marks) || 10,
        statement,
        difficulty,
        status,
        solveCount,
        String(q.solution_notes || ""),
        q.material_id ? Number(q.material_id) : null
      );

      createdIds.push(Number(res.lastInsertRowid));

      if (topicId && status === "solved") {
        db.prepare("UPDATE topics SET stage_qbank_solved = 1, updated_at = datetime('now') WHERE id = ?").run(
          topicId
        );
      }
    }

    return NextResponse.json({ createdIds, count: createdIds.length }, { status: 201 });
  } catch (err) {
    console.error("POST /api/questions error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save question" },
      { status: 500 }
    );
  }
}
