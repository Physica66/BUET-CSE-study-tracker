import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { runGapAnalysis, toGeminiErrorResponse } from "@/lib/gemini";
import type { Course, TermFinalQuestion, Topic, TopicAnalytics } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const { courseId } = await req.json();

    if (!courseId) {
      return NextResponse.json({ error: "courseId is required" }, { status: 400 });
    }

    const id = Number(courseId);
    const course = db
      .prepare("SELECT * FROM courses WHERE id = ?")
      .get(id) as unknown as Course | undefined;

    if (!course) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    const topics = db
      .prepare("SELECT * FROM topics WHERE course_id = ? ORDER BY sort_order ASC")
      .all(id) as unknown as Topic[];

    const questions = db
      .prepare(
        `SELECT q.*, t.title AS topic_title
         FROM questions q
         LEFT JOIN topics t ON t.id = q.topic_id
         WHERE q.course_id = ?
         ORDER BY q.year DESC`
      )
      .all(id) as unknown as TermFinalQuestion[];

    const topicAnalytics: TopicAnalytics[] = topics.map((t) => {
      const tQs = questions.filter((q) => q.topic_id === t.id);
      const solved = tQs.filter((q) => q.status === "solved").length;
      const resolve = tQs.filter((q) => q.status === "resolve_before_exam").length;
      const totalMarks = tQs.reduce((sum, q) => sum + Number(q.marks || 0), 0);
      const years = Array.from(new Set(tQs.map((q) => q.year))).sort((a, b) => b - a);
      const solveRate = tQs.length > 0 ? Math.round((solved / tQs.length) * 100) : 0;
      return {
        ...t,
        material_count: 0,
        question_count: tQs.length,
        solved_count: solved,
        resolve_count: resolve,
        total_marks: totalMarks,
        years_appeared: years,
        solve_rate: solveRate,
        priority_score: totalMarks,
        youtube_count: 0,
        youtube_completed_count: 0,
        due_recall_count: 0,
        total_recall_count: 0,
        latest_feynman_score: null,
        formula_count: 0,
      };
    });

    const result = await runGapAnalysis(course, topicAnalytics, questions);
    return NextResponse.json({ result });
  } catch (err) {
    console.error("POST /api/ai/gap-analysis error:", err);
    return toGeminiErrorResponse(err, "Gap analysis failed");
  }
}
