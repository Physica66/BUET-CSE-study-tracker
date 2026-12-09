import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import type { Course, TutorMasteryStage, TutorTargetExamMode } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ courseId: string }> }
) {
  try {
    const { courseId } = await context.params;
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT s.*,
                t.title AS topic_title,
                (SELECT COUNT(*) FROM course_tutor_messages m WHERE m.session_id = s.id) AS message_count
         FROM course_tutor_sessions s
         LEFT JOIN topics t ON t.id = s.topic_id
         WHERE s.course_id = ?
         ORDER BY s.updated_at DESC, s.id DESC`
      )
      .all(Number(courseId)) as Array<{
      id: number;
      course_id: number;
      topic_id: number | null;
      topic_title: string | null;
      title: string;
      mastery_stage: TutorMasteryStage;
      target_exam_mode: TutorTargetExamMode;
      selected_material_ids_json: string;
      last_interaction_id: string | null;
      message_count: number;
      created_at: string;
      updated_at: string;
    }>;

    const sessions = rows.map((r) => ({
      id: r.id,
      course_id: r.course_id,
      topic_id: r.topic_id,
      topic_title: r.topic_title,
      title: r.title,
      mastery_stage: r.mastery_stage,
      target_exam_mode: r.target_exam_mode,
      selected_material_ids: JSON.parse(r.selected_material_ids_json || "[]") as number[],
      last_interaction_id: r.last_interaction_id,
      message_count: r.message_count,
      created_at: r.created_at,
      updated_at: r.updated_at,
    }));

    return NextResponse.json({ sessions });
  } catch (err) {
    console.error("GET /api/courses/[courseId]/tutor/sessions error:", err);
    return NextResponse.json({ error: "Failed to list tutor sessions" }, { status: 500 });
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

    const course = db
      .prepare("SELECT * FROM courses WHERE id = ?")
      .get(cid) as unknown as Course | undefined;
    if (!course) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    const topicId = body.topic_id ? Number(body.topic_id) : null;
    const topic = topicId
      ? (db.prepare("SELECT title FROM topics WHERE id = ?").get(topicId) as
          | { title: string }
          | undefined)
      : undefined;

    const masteryStage: TutorMasteryStage = [
      "beginner",
      "intermediate",
      "advanced",
      "exam_drill",
    ].includes(body.mastery_stage)
      ? body.mastery_stage
      : "beginner";

    let targetExamMode: TutorTargetExamMode = [
      "all",
      "term_final",
      "ct",
      "lab_quiz",
    ].includes(body.target_exam_mode)
      ? body.target_exam_mode
      : course.type === "sessional"
      ? "lab_quiz"
      : "term_final";

    // Guard lab_quiz for theory courses
    if (course.type === "theory" && targetExamMode === "lab_quiz") {
      targetExamMode = "term_final";
    }

    const selectedMaterialIds = Array.isArray(body.selected_material_ids)
      ? body.selected_material_ids.map(Number)
      : [];

    const title =
      String(body.title || "").trim() ||
      (topic ? `${topic.title} — Lesson` : `${course.code} Full-Course Lesson`);

    const res = db
      .prepare(
        `INSERT INTO course_tutor_sessions (
          course_id, topic_id, title, mastery_stage, target_exam_mode, selected_material_ids_json
        ) VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        cid,
        topicId,
        title,
        masteryStage,
        targetExamMode,
        JSON.stringify(selectedMaterialIds)
      );

    const newId = Number(res.lastInsertRowid);
    const created = db
      .prepare(
        `SELECT s.*, t.title AS topic_title
         FROM course_tutor_sessions s
         LEFT JOIN topics t ON t.id = s.topic_id
         WHERE s.id = ?`
      )
      .get(newId) as {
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
    };

    return NextResponse.json(
      {
        session: {
          id: created.id,
          course_id: created.course_id,
          topic_id: created.topic_id,
          topic_title: created.topic_title,
          title: created.title,
          mastery_stage: created.mastery_stage,
          target_exam_mode: created.target_exam_mode,
          selected_material_ids: JSON.parse(created.selected_material_ids_json || "[]"),
          last_interaction_id: created.last_interaction_id,
          message_count: 0,
          created_at: created.created_at,
          updated_at: created.updated_at,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/courses/[courseId]/tutor/sessions error:", err);
    return NextResponse.json({ error: "Failed to create tutor session" }, { status: 500 });
  }
}
