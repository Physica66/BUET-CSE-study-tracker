import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import type { ConfidenceLevel, SolveOutcome, TermFinalQuestion } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ questionId: string }> }
) {
  try {
    const { questionId } = await context.params;
    const qid = Number(questionId);
    const db = getDb();

    const question = db
      .prepare("SELECT * FROM questions WHERE id = ?")
      .get(qid) as unknown as TermFinalQuestion | undefined;
    if (!question) {
      return NextResponse.json({ error: "Question not found" }, { status: 404 });
    }

    const body = await req.json();
    const confidence: ConfidenceLevel =
      body.confidence === "guessing" || body.confidence === "confident"
        ? body.confidence
        : "unsure";
    const outcome: SolveOutcome =
      body.outcome === "clean" || body.outcome === "stuck" ? body.outcome : "hint";
    const awardedMarks =
      body.awarded_marks !== undefined && body.awarded_marks !== null
        ? Number(body.awarded_marks)
        : null;
    const maxMarks = body.max_marks ? Number(body.max_marks) : question.marks;
    const imagePaths = Array.isArray(body.image_paths) ? body.image_paths : [];
    const aiFeedback = body.ai_feedback || null;
    const notes = String(body.notes || "").trim();
    const addToMistakeGraveyard = body.add_to_mistake_graveyard !== false && outcome !== "clean";

    const logRes = db
      .prepare(
        `INSERT INTO question_solve_logs (
          question_id, course_id, confidence, outcome, awarded_marks, max_marks,
          image_paths_json, ai_feedback_json, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        qid,
        question.course_id,
        confidence,
        outcome,
        awardedMarks,
        maxMarks,
        JSON.stringify(imagePaths),
        aiFeedback ? JSON.stringify(aiFeedback) : null,
        notes
      );

    // Update question status, solve_count, confidence & outcome
    const nextStatus = outcome === "clean" ? "solved" : "resolve_before_exam";
    db.prepare(
      `UPDATE questions
       SET status = ?,
           solve_count = solve_count + 1,
           last_solved_at = datetime('now'),
           last_confidence = ?,
           last_outcome = ?
       WHERE id = ?`
    ).run(nextStatus, confidence, outcome, qid);

    if (outcome === "clean" && question.topic_id) {
      db.prepare(
        "UPDATE topics SET stage_qbank_solved = 1, updated_at = datetime('now') WHERE id = ?"
      ).run(question.topic_id);
    }

    // Auto-add to Mistake Graveyard if hint/stuck
    let mistakeCreatedId: number | null = null;
    if (addToMistakeGraveyard) {
      const mistakesList = Array.isArray(aiFeedback?.mistakes_found)
        ? aiFeedback.mistakes_found.join("; ")
        : "";
      const whatWrong =
        mistakesList ||
        notes ||
        `Got ${outcome.toUpperCase()} on ${question.year} ${question.question_part} (confidence: ${confidence})`;
      const fix = aiFeedback?.improvement_tip || "Re-solve cleanly from scratch without hints.";
      const rule =
        confidence === "confident"
          ? `Calibration trap! Was confident but ${outcome} — verify assumptions before writing.`
          : "Re-verify key step before exam.";

      const mRes = db
        .prepare(
          `INSERT INTO mistake_graveyard (
            course_id, topic_id, question_id, source_label, mistake_type,
            what_went_wrong, correct_fix, prevention_rule, status, next_review_at
          ) VALUES (?, ?, ?, ?, 'conceptual', ?, ?, ?, 'active', datetime('now'))`
        )
        .run(
          question.course_id,
          question.topic_id,
          qid,
          `${question.year} ${question.question_part}`,
          whatWrong,
          fix,
          rule
        );
      mistakeCreatedId = Number(mRes.lastInsertRowid);
    }

    return NextResponse.json(
      {
        ok: true,
        logId: Number(logRes.lastInsertRowid),
        mistakeCreatedId,
        nextStatus,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/questions/[questionId]/log-attempt error:", err);
    return NextResponse.json({ error: "Failed to log question attempt" }, { status: 500 });
  }
}
