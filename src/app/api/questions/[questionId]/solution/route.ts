import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getLastGeminiRunMeta, runGenerateQuestionSolution, toGeminiErrorResponse } from "@/lib/gemini";
import type { Course, TermFinalQuestion, Topic } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ questionId: string }> }
) {
  try {
    const { questionId } = await context.params;
    const qid = Number(questionId);
    const db = getDb();

    let regenerate = false;
    let strictPrimary = false;
    try {
      const body = await req.json();
      regenerate = Boolean(body?.regenerate);
      strictPrimary = Boolean(body?.strictPrimary);
    } catch {
      // Optional body
    }

    const question = db
      .prepare("SELECT * FROM questions WHERE id = ?")
      .get(qid) as unknown as TermFinalQuestion | undefined;
    if (!question) {
      return NextResponse.json({ error: "Question not found" }, { status: 404 });
    }

    if (!regenerate && question.step_by_step_solution_md?.trim()) {
      return NextResponse.json({
        step_by_step_solution_md: question.step_by_step_solution_md,
        cached: true,
        model_used: question.model_used || undefined,
        used_fallback: Boolean(question.used_fallback),
        fallback_used: Boolean(question.used_fallback),
      });
    }

    const course = db
      .prepare("SELECT * FROM courses WHERE id = ?")
      .get(question.course_id) as unknown as Course;

    const topic = question.topic_id
      ? ((db
          .prepare("SELECT * FROM topics WHERE id = ?")
          .get(question.topic_id) as unknown as Topic | undefined) ?? null)
      : null;

    const solutionMd = await runGenerateQuestionSolution(course, question, topic, { strictPrimary });
    const meta = getLastGeminiRunMeta();

    db.prepare(
      "UPDATE questions SET step_by_step_solution_md = ?, model_used = ?, used_fallback = ? WHERE id = ?"
    ).run(solutionMd, meta.model_used, meta.fallback_used ? 1 : 0, qid);

    return NextResponse.json({
      step_by_step_solution_md: solutionMd,
      cached: false,
      model_used: meta.model_used,
      used_fallback: meta.fallback_used,
      fallback_used: meta.fallback_used,
    });
  } catch (err) {
    console.error("POST /api/questions/[questionId]/solution error:", err);
    return toGeminiErrorResponse(err, "Failed to generate solution");
  }
}
