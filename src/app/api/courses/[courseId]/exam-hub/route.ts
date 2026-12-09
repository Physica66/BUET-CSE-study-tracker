import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import type { Course, ExamHubType } from "@/lib/types";

export const dynamic = "force-dynamic";

function validateHubForCourse(course: Course, hubType: string): hubType is ExamHubType {
  if (course.type === "theory") {
    return hubType === "term_final" || hubType === "ct";
  }
  return hubType === "lab_quiz";
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ courseId: string }> }
) {
  try {
    const { courseId } = await context.params;
    const cid = Number(courseId);
    const hubType = String(req.nextUrl.searchParams.get("hubType") || "");
    const db = getDb();

    const course = db
      .prepare("SELECT * FROM courses WHERE id = ?")
      .get(cid) as unknown as Course | undefined;
    if (!course) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }
    if (!validateHubForCourse(course, hubType)) {
      return NextResponse.json(
        { error: `Hub "${hubType}" is not available for ${course.type} course ${course.code}.` },
        { status: 400 }
      );
    }

    let row = db
      .prepare("SELECT * FROM exam_prep_hubs WHERE course_id = ? AND hub_type = ?")
      .get(cid, hubType) as
      | {
          id: number;
          course_id: number;
          hub_type: ExamHubType;
          selected_topic_ids_json: string;
          cheat_sheet_md: string;
          cheat_sheet_updated_at: string | null;
          updated_at: string;
        }
      | undefined;

    if (!row) {
      const allTopicIds = (
        db
          .prepare("SELECT id FROM topics WHERE course_id = ? ORDER BY sort_order ASC")
          .all(cid) as Array<{ id: number }>
      ).map((t) => t.id);

      const res = db
        .prepare(
          `INSERT INTO exam_prep_hubs (course_id, hub_type, selected_topic_ids_json)
           VALUES (?, ?, ?)`
        )
        .run(cid, hubType, JSON.stringify(allTopicIds));

      row = db
        .prepare("SELECT * FROM exam_prep_hubs WHERE id = ?")
        .get(Number(res.lastInsertRowid)) as typeof row;
    }

    return NextResponse.json({
      hub: {
        id: row!.id,
        course_id: row!.course_id,
        hub_type: row!.hub_type,
        selected_topic_ids: JSON.parse(row!.selected_topic_ids_json || "[]") as number[],
        cheat_sheet_md: row!.cheat_sheet_md,
        cheat_sheet_updated_at: row!.cheat_sheet_updated_at,
        updated_at: row!.updated_at,
      },
    });
  } catch (err) {
    console.error("GET /api/courses/[courseId]/exam-hub error:", err);
    return NextResponse.json({ error: "Failed to load exam hub" }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ courseId: string }> }
) {
  try {
    const { courseId } = await context.params;
    const cid = Number(courseId);
    const db = getDb();
    const body = await req.json();
    const hubType = String(body.hub_type || "");

    const course = db
      .prepare("SELECT * FROM courses WHERE id = ?")
      .get(cid) as unknown as Course | undefined;
    if (!course) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }
    if (!validateHubForCourse(course, hubType)) {
      return NextResponse.json(
        { error: `Hub "${hubType}" is not available for ${course.type} course ${course.code}.` },
        { status: 400 }
      );
    }

    // Ensure row exists
    db.prepare(
      `INSERT INTO exam_prep_hubs (course_id, hub_type, selected_topic_ids_json)
       VALUES (?, ?, '[]')
       ON CONFLICT(course_id, hub_type) DO NOTHING`
    ).run(cid, hubType);

    if (Array.isArray(body.selected_topic_ids)) {
      db.prepare(
        `UPDATE exam_prep_hubs
         SET selected_topic_ids_json = ?, updated_at = datetime('now')
         WHERE course_id = ? AND hub_type = ?`
      ).run(JSON.stringify(body.selected_topic_ids.map(Number)), cid, hubType);
    }

    if (typeof body.cheat_sheet_md === "string") {
      db.prepare(
        `UPDATE exam_prep_hubs
         SET cheat_sheet_md = ?, cheat_sheet_updated_at = ?, updated_at = datetime('now')
         WHERE course_id = ? AND hub_type = ?`
      ).run(body.cheat_sheet_md, new Date().toISOString(), cid, hubType);
    }

    const row = db
      .prepare("SELECT * FROM exam_prep_hubs WHERE course_id = ? AND hub_type = ?")
      .get(cid, hubType) as {
      id: number;
      course_id: number;
      hub_type: ExamHubType;
      selected_topic_ids_json: string;
      cheat_sheet_md: string;
      cheat_sheet_updated_at: string | null;
      updated_at: string;
    };

    return NextResponse.json({
      hub: {
        id: row.id,
        course_id: row.course_id,
        hub_type: row.hub_type,
        selected_topic_ids: JSON.parse(row.selected_topic_ids_json || "[]") as number[],
        cheat_sheet_md: row.cheat_sheet_md,
        cheat_sheet_updated_at: row.cheat_sheet_updated_at,
        updated_at: row.updated_at,
      },
    });
  } catch (err) {
    console.error("PATCH /api/courses/[courseId]/exam-hub error:", err);
    return NextResponse.json({ error: "Failed to update exam hub" }, { status: 500 });
  }
}
