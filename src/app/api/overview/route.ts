import { NextRequest, NextResponse } from "next/server";
import { BUET_CSE_CURRICULUM } from "@/lib/curriculum";
import { getDb, getSetting } from "@/lib/db";
import { getGeminiConfig } from "@/lib/gemini";
import type {
  CourseWithStats,
  DailyStudyPlanPayload,
  RoutineSlot,
  SessionalItem,
  Term,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const db = getDb();
    const terms = db
      .prepare("SELECT * FROM terms ORDER BY code ASC")
      .all() as unknown as Term[];

    const requestedTermId = req.nextUrl.searchParams.get("termId");
    let activeTerm: Term | undefined;
    if (requestedTermId) {
      activeTerm = terms.find((t) => t.id === Number(requestedTermId));
    }
    if (!activeTerm) {
      activeTerm = terms.find((t) => t.is_active === 1) || terms[0];
    }

    if (!activeTerm) {
      return NextResponse.json({
        terms: [],
        activeTerm: null,
        courses: [],
        upcomingSessionals: [],
        availableCatalogTerms: BUET_CSE_CURRICULUM.map((t) => ({
          code: t.code,
          name: t.name,
          courseCount: t.courses.length,
        })),
        geminiConfigured: Boolean(getGeminiConfig().apiKey),
        geminiModel: getGeminiConfig().model,
      });
    }

    const rawCourses = db
      .prepare(
        `
        SELECT
          c.*,
          (SELECT COUNT(*) FROM topics t WHERE t.course_id = c.id) AS topic_count,
          (SELECT COUNT(*) FROM topics t WHERE t.course_id = c.id AND t.stage_slide_reviewed = 1) AS slides_reviewed_count,
          (SELECT COUNT(*) FROM topics t WHERE t.course_id = c.id AND t.stage_note_added = 1) AS notes_added_count,
          (SELECT COUNT(*) FROM topics t WHERE t.course_id = c.id AND t.stage_qbank_solved = 1) AS qbank_solved_count,
          (SELECT COUNT(*) FROM topics t WHERE t.course_id = c.id AND t.stage_revision_ready = 1) AS revision_ready_count,
          (SELECT COUNT(*) FROM materials m WHERE m.course_id = c.id) AS material_count,
          (SELECT COUNT(*) FROM questions q WHERE q.course_id = c.id) AS question_count,
          (SELECT COUNT(*) FROM questions q WHERE q.course_id = c.id AND q.status = 'solved') AS solved_question_count,
          (SELECT COUNT(*) FROM sessional_items s WHERE s.course_id = c.id AND s.status IN ('todo', 'in_progress')) AS pending_sessional_count
        FROM courses c
        WHERE c.term_id = ?
        ORDER BY CASE WHEN c.type = 'theory' THEN 0 ELSE 1 END, c.code ASC
      `
      )
      .all(activeTerm.id) as unknown as Array<
      Omit<CourseWithStats, "mastery_percent">
    >;

    const courses: CourseWithStats[] = rawCourses.map((c) => {
      const totalStageSlots = c.topic_count * 4;
      const completedSlots =
        c.slides_reviewed_count +
        c.notes_added_count +
        c.qbank_solved_count +
        c.revision_ready_count;
      const mastery_percent =
        totalStageSlots > 0 ? Math.round((completedSlots / totalStageSlots) * 100) : 0;
      return { ...c, mastery_percent };
    });

    const upcomingSessionals = db
      .prepare(
        `
        SELECT
          s.*,
          c.code AS course_code,
          c.title AS course_title,
          c.color AS course_color
        FROM sessional_items s
        JOIN courses c ON c.id = s.course_id
        WHERE c.term_id = ?
        ORDER BY
          CASE WHEN s.status IN ('todo', 'in_progress') THEN 0 ELSE 1 END,
          CASE WHEN s.due_date IS NULL THEN 1 ELSE 0 END,
          s.due_date ASC
      `
      )
      .all(activeTerm.id) as unknown as SessionalItem[];

    const existingCodes = new Set(terms.map((t) => t.code));
    const availableCatalogTerms = BUET_CSE_CURRICULUM.filter(
      (t) => !existingCodes.has(t.code)
    ).map((t) => ({
      code: t.code,
      name: t.name,
      courseCount: t.courses.length,
    }));

    const gemini = getGeminiConfig();

    // Strictly current_batch routine slots for live clocks & schedule bar
    const routineSlots = db
      .prepare(
        `SELECT r.*, c.title AS course_title, c.color AS course_color
         FROM routine_slots r
         LEFT JOIN courses c ON c.id = r.course_id
         WHERE r.term_id = ? AND COALESCE(r.source_scope, 'current_batch') = 'current_batch'
         ORDER BY
           CASE r.day_of_week
             WHEN 'Sunday' THEN 0
             WHEN 'Monday' THEN 1
             WHEN 'Tuesday' THEN 2
             WHEN 'Wednesday' THEN 3
             WHEN 'Thursday' THEN 4
             WHEN 'Friday' THEN 5
             WHEN 'Saturday' THEN 6
           END,
           r.start_time ASC`
      )
      .all(activeTerm.id) as unknown as RoutineSlot[];

    const todayKey = new Date().toLocaleDateString("en-CA");
    const planRow = db
      .prepare("SELECT * FROM daily_study_plans WHERE plan_date = ? LIMIT 1")
      .get(todayKey) as
      | {
          id: number;
          plan_date: string;
          day_of_week: string;
          plan_json: string;
          created_at: string;
          updated_at: string;
        }
      | undefined;

    const todayPlan = planRow
      ? {
          id: planRow.id,
          plan_date: planRow.plan_date,
          day_of_week: planRow.day_of_week,
          plan: JSON.parse(planRow.plan_json) as DailyStudyPlanPayload,
          created_at: planRow.created_at,
          updated_at: planRow.updated_at,
        }
      : null;

    const focusPins = db
      .prepare(
        "SELECT * FROM today_focus_pins WHERE plan_date = ? ORDER BY priority_order ASC, id ASC"
      )
      .all(todayKey);

    const seniorArchiveRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM materials m
         JOIN courses c ON c.id = m.course_id
         WHERE c.term_id = ? AND m.source_scope = 'senior_archive'`
      )
      .get(activeTerm.id) as { cnt: number };

    const includeSeniorArchiveInAi = getSetting("include_senior_archive_in_ai") === "1";

    return NextResponse.json({
      terms,
      activeTerm,
      courses,
      upcomingSessionals,
      routineSlots,
      todayPlan,
      focusPins,
      availableCatalogTerms,
      geminiConfigured: Boolean(gemini.apiKey),
      geminiModel: gemini.model,
      includeSeniorArchiveInAi,
      seniorArchiveCount: seniorArchiveRow?.cnt || 0,
    });
  } catch (err) {
    console.error("GET /api/overview error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load overview" },
      { status: 500 }
    );
  }
}
