import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { runVivaTriagePrompts, toGeminiErrorResponse } from "@/lib/gemini";
import type { Course, MistakeEntry, SessionalItem, Topic, TopicAnalytics } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ courseId: string }> }
) {
  try {
    const { courseId } = await context.params;
    const cid = Number(courseId);
    const db = getDb();

    const course = db
      .prepare("SELECT * FROM courses WHERE id = ?")
      .get(cid) as unknown as Course | undefined;
    if (!course) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    const topics = db
      .prepare("SELECT * FROM topics WHERE course_id = ? ORDER BY sort_order ASC")
      .all(cid) as unknown as Topic[];

    const weakTopics: TopicAnalytics[] = topics.map((t) => {
      const qStats = db
        .prepare(
          `SELECT COUNT(*) AS cnt,
                  SUM(CASE WHEN status = 'solved' THEN 1 ELSE 0 END) AS solved,
                  COALESCE(SUM(marks), 0) AS marks
           FROM questions WHERE topic_id = ?`
        )
        .get(t.id) as { cnt: number; solved: number | null; marks: number };

      const feynman = db
        .prepare("SELECT score FROM feynman_checks WHERE topic_id = ? ORDER BY id DESC LIMIT 1")
        .get(t.id) as { score: number } | undefined;

      const solveRate = qStats.cnt ? Math.round(((qStats.solved || 0) / qStats.cnt) * 100) : 0;
      return {
        ...t,
        material_count: 0,
        question_count: qStats.cnt,
        solved_count: qStats.solved || 0,
        resolve_count: 0,
        total_marks: qStats.marks,
        years_appeared: [],
        solve_rate: solveRate,
        priority_score: qStats.marks * (1 - solveRate / 100),
        youtube_count: 0,
        youtube_completed_count: 0,
        due_recall_count: 0,
        total_recall_count: 0,
        latest_feynman_score: feynman?.score ?? null,
        formula_count: 0,
      };
    });

    const activeMistakes = db
      .prepare("SELECT * FROM mistake_graveyard WHERE course_id = ? AND status = 'active' ORDER BY id DESC LIMIT 10")
      .all(cid) as unknown as MistakeEntry[];

    const sessionals = db
      .prepare("SELECT * FROM sessional_items WHERE course_id = ? ORDER BY id DESC LIMIT 8")
      .all(cid) as unknown as SessionalItem[];

    const prompts = await runVivaTriagePrompts(
      course,
      weakTopics.sort((a, b) => b.priority_score - a.priority_score),
      activeMistakes,
      sessionals
    );

    return NextResponse.json({ prompts });
  } catch (err) {
    console.error("POST /api/courses/[courseId]/viva-triage error:", err);
    return toGeminiErrorResponse(err, "Failed to generate viva triage prompts");
  }
}
