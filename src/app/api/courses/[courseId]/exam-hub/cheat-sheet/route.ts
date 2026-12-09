import { NextRequest, NextResponse } from "next/server";
import { getDb, getSetting } from "@/lib/db";
import { runGenerateExamCheatSheet, toGeminiErrorResponse } from "@/lib/gemini";
import type {
  Course,
  ExamHubType,
  Material,
  MistakeEntry,
  Topic,
  TopicAnalytics,
  TopicFormula,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ courseId: string }> }
) {
  try {
    const { courseId } = await context.params;
    const cid = Number(courseId);
    const db = getDb();
    const body = await req.json();
    const hubType = String(body.hub_type || "") as ExamHubType;
    const requestedTopicIds: number[] = Array.isArray(body.selected_topic_ids)
      ? body.selected_topic_ids.map(Number)
      : [];

    const course = db
      .prepare("SELECT * FROM courses WHERE id = ?")
      .get(cid) as unknown as Course | undefined;
    if (!course) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }
    if (
      (course.type === "theory" && hubType === "lab_quiz") ||
      (course.type === "sessional" && hubType !== "lab_quiz")
    ) {
      return NextResponse.json({ error: "Hub type not valid for this course" }, { status: 400 });
    }

    const allTopics = db
      .prepare("SELECT * FROM topics WHERE course_id = ? ORDER BY sort_order ASC")
      .all(cid) as unknown as Topic[];

    const scopeSet = new Set(
      requestedTopicIds.length > 0 ? requestedTopicIds : allTopics.map((t) => t.id)
    );

    const scopedTopics: TopicAnalytics[] = allTopics
      .filter((t) => scopeSet.has(t.id))
      .map((t) => {
        const qStats = db
          .prepare(
            `SELECT COUNT(*) AS cnt, SUM(CASE WHEN status = 'solved' THEN 1 ELSE 0 END) AS solved, COALESCE(SUM(marks), 0) AS marks
             FROM questions WHERE topic_id = ?`
          )
          .get(t.id) as { cnt: number; solved: number | null; marks: number };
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
          priority_score: qStats.marks,
          youtube_count: 0,
          youtube_completed_count: 0,
          due_recall_count: 0,
          total_recall_count: 0,
          latest_feynman_score: null,
          formula_count: 0,
        };
      });

    const formulas = (
      db
        .prepare("SELECT * FROM topic_formulas WHERE course_id = ? ORDER BY topic_id ASC, id ASC")
        .all(cid) as unknown as TopicFormula[]
    ).filter((f) => scopeSet.has(f.topic_id));

    const includeSenior = getSetting("include_senior_archive_in_ai") === "1";
    const requestedMatIds: number[] = Array.isArray(body.selected_material_ids)
      ? body.selected_material_ids.map(Number).filter(Boolean)
      : [];
    const requestedMatSet = new Set(requestedMatIds);

    const allMaterials = db
      .prepare(
        `SELECT * FROM materials
         WHERE course_id = ?
           ${
             requestedMatIds.length > 0 || includeSenior
               ? ""
               : "AND COALESCE(source_scope, 'current_batch') = 'current_batch'"
           }
         ORDER BY created_at DESC`
      )
      .all(cid) as unknown as Material[];

    const materials =
      requestedMatIds.length > 0
        ? allMaterials.filter((m) => requestedMatSet.has(m.id))
        : allMaterials.filter((m) => !m.topic_id || scopeSet.has(m.topic_id));

    const mistakes = (
      db
        .prepare("SELECT * FROM mistake_graveyard WHERE course_id = ? AND status = 'active'")
        .all(cid) as unknown as MistakeEntry[]
    ).filter((m) => !m.topic_id || scopeSet.has(m.topic_id));

    const md = await runGenerateExamCheatSheet(
      course,
      hubType,
      scopedTopics,
      formulas,
      materials,
      mistakes
    );

    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO exam_prep_hubs (course_id, hub_type, selected_topic_ids_json, cheat_sheet_md, cheat_sheet_updated_at, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(course_id, hub_type) DO UPDATE SET
         selected_topic_ids_json = excluded.selected_topic_ids_json,
         cheat_sheet_md = excluded.cheat_sheet_md,
         cheat_sheet_updated_at = excluded.cheat_sheet_updated_at,
         updated_at = datetime('now')`
    ).run(cid, hubType, JSON.stringify(Array.from(scopeSet)), md, now);

    return NextResponse.json({
      cheat_sheet_md: md,
      cheat_sheet_updated_at: now,
    });
  } catch (err) {
    console.error("POST /api/courses/[courseId]/exam-hub/cheat-sheet error:", err);
    return toGeminiErrorResponse(err, "Failed to generate cheat sheet");
  }
}
