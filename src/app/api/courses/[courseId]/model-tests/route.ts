import { NextRequest, NextResponse } from "next/server";
import { getDb, getSetting } from "@/lib/db";
import { runGenerateModelTest, toGeminiErrorResponse } from "@/lib/gemini";
import type {
  Course,
  ExamHubType,
  Material,
  MistakeEntry,
  ModelTestAttemptFeedback,
  ModelTestPayload,
  TermFinalQuestion,
  Topic,
  TopicAnalytics,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ courseId: string }> }
) {
  try {
    const { courseId } = await context.params;
    const cid = Number(courseId);
    const hubType = req.nextUrl.searchParams.get("hubType");
    const db = getDb();

    const rows = hubType
      ? (db
          .prepare(
            "SELECT * FROM model_tests WHERE course_id = ? AND hub_type = ? ORDER BY id DESC"
          )
          .all(cid, hubType) as Array<{
          id: number;
          course_id: number;
          hub_type: ExamHubType;
          title: string;
          duration_minutes: number;
          total_marks: number;
          selected_topic_ids_json: string;
          test_json: string;
          created_at: string;
        }>)
      : (db
          .prepare("SELECT * FROM model_tests WHERE course_id = ? ORDER BY id DESC")
          .all(cid) as Array<{
          id: number;
          course_id: number;
          hub_type: ExamHubType;
          title: string;
          duration_minutes: number;
          total_marks: number;
          selected_topic_ids_json: string;
          test_json: string;
          created_at: string;
        }>);

    const attemptRows = db
      .prepare("SELECT * FROM model_test_attempts WHERE course_id = ? ORDER BY id DESC")
      .all(cid) as Array<{
      id: number;
      model_test_id: number;
      course_id: number;
      time_spent_seconds: number;
      student_answers_json: string;
      solution_image_path: string | null;
      ai_feedback_json: string | null;
      score_obtained: number | null;
      confidence: string | null;
      created_at: string;
    }>;

    const tests = rows.map((r) => ({
      id: r.id,
      course_id: r.course_id,
      hub_type: r.hub_type,
      title: r.title,
      duration_minutes: r.duration_minutes,
      total_marks: r.total_marks,
      selected_topic_ids: JSON.parse(r.selected_topic_ids_json || "[]") as number[],
      test: JSON.parse(r.test_json) as ModelTestPayload,
      created_at: r.created_at,
    }));

    const attempts = attemptRows.map((a) => ({
      id: a.id,
      model_test_id: a.model_test_id,
      course_id: a.course_id,
      time_spent_seconds: a.time_spent_seconds,
      student_answers: JSON.parse(a.student_answers_json || "{}") as Record<string, string>,
      solution_image_path: a.solution_image_path,
      ai_feedback: a.ai_feedback_json
        ? (JSON.parse(a.ai_feedback_json) as ModelTestAttemptFeedback)
        : null,
      score_obtained: a.score_obtained,
      confidence: a.confidence || "unsure",
      created_at: a.created_at,
    }));

    return NextResponse.json({ tests, attempts });
  } catch (err) {
    console.error("GET /api/courses/[courseId]/model-tests error:", err);
    return NextResponse.json({ error: "Failed to load model tests" }, { status: 500 });
  }
}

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
      return NextResponse.json(
        { error: `Model test type "${hubType}" is not valid for ${course.type} course ${course.code}.` },
        { status: 400 }
      );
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

    const pastQuestions = (
      db
        .prepare("SELECT * FROM questions WHERE course_id = ? ORDER BY year DESC")
        .all(cid) as unknown as TermFinalQuestion[]
    ).filter((q) => !q.topic_id || scopeSet.has(q.topic_id));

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

    const mistakes = db
      .prepare("SELECT * FROM mistake_graveyard WHERE course_id = ? AND status = 'active'")
      .all(cid) as unknown as MistakeEntry[];

    const generated = await runGenerateModelTest(
      course,
      hubType,
      scopedTopics,
      pastQuestions,
      materials,
      mistakes
    );

    const res = db
      .prepare(
        `INSERT INTO model_tests (course_id, hub_type, title, duration_minutes, total_marks, selected_topic_ids_json, test_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        cid,
        hubType,
        generated.title,
        generated.duration_minutes,
        generated.total_marks,
        JSON.stringify(Array.from(scopeSet)),
        JSON.stringify(generated.test)
      );

    return NextResponse.json(
      {
        test: {
          id: Number(res.lastInsertRowid),
          course_id: cid,
          hub_type: hubType,
          title: generated.title,
          duration_minutes: generated.duration_minutes,
          total_marks: generated.total_marks,
          selected_topic_ids: Array.from(scopeSet),
          test: generated.test,
          created_at: new Date().toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/courses/[courseId]/model-tests error:", err);
    return toGeminiErrorResponse(err, "Failed to generate sample model test");
  }
}
