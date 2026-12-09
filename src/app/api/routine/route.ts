import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import type { Course, DailyStudyPlanPayload, RoutineSlot } from "@/lib/types";

export const dynamic = "force-dynamic";

const VALID_DAYS = new Set([
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
]);

function normalizeCode(code: string) {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function matchCourseId(courses: Course[], rawCode: string): number | null {
  const norm = normalizeCode(rawCode);
  if (!norm) return null;
  for (const c of courses) {
    if (normalizeCode(c.code) === norm) return c.id;
    if (c.old_equivalent && normalizeCode(c.old_equivalent) === norm) return c.id;
  }
  for (const c of courses) {
    if (norm.includes(normalizeCode(c.code))) return c.id;
  }
  return null;
}

export async function GET(req: NextRequest) {
  try {
    const db = getDb();
    const termIdParam = req.nextUrl.searchParams.get("termId");
    const activeTerm = termIdParam
      ? (db.prepare("SELECT id FROM terms WHERE id = ?").get(Number(termIdParam)) as
          | { id: number }
          | undefined)
      : (db.prepare("SELECT id FROM terms WHERE is_active = 1 LIMIT 1").get() as
          | { id: number }
          | undefined);

    const termId = activeTerm?.id;

    const includeSenior = req.nextUrl.searchParams.get("includeSenior") === "1";
    const scopeFilter = includeSenior
      ? ""
      : "AND COALESCE(r.source_scope, 'current_batch') = 'current_batch'";

    const slots = termId
      ? (db
          .prepare(
            `SELECT r.*, c.title AS course_title, c.color AS course_color
             FROM routine_slots r
             LEFT JOIN courses c ON c.id = r.course_id
             WHERE r.term_id = ? ${scopeFilter}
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
          .all(termId) as unknown as RoutineSlot[])
      : [];

    const todayKey = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD in local time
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

    return NextResponse.json({ slots, todayPlan });
  } catch (err) {
    console.error("GET /api/routine error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load routine" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const body = await req.json();

    const activeTerm = body.term_id
      ? { id: Number(body.term_id) }
      : (db.prepare("SELECT id FROM terms WHERE is_active = 1 LIMIT 1").get() as
          | { id: number }
          | undefined);

    if (!activeTerm) {
      return NextResponse.json({ error: "No active term found" }, { status: 400 });
    }

    const dayOfWeek = String(body.day_of_week || "Sunday").trim();
    if (!VALID_DAYS.has(dayOfWeek)) {
      return NextResponse.json({ error: "Invalid day_of_week" }, { status: 400 });
    }

    const startTime = String(body.start_time || "").trim();
    const endTime = String(body.end_time || "").trim();
    if (!startTime || !endTime) {
      return NextResponse.json(
        { error: "start_time and end_time are required" },
        { status: 400 }
      );
    }

    const courses = db
      .prepare("SELECT * FROM courses WHERE term_id = ?")
      .all(activeTerm.id) as unknown as Course[];

    const rawCode = String(body.course_code_raw || "").trim();
    const matchedCourseId = body.course_id
      ? Number(body.course_id)
      : matchCourseId(courses, rawCode);

    const matchedCourse = courses.find((c) => c.id === matchedCourseId);
    const slotType =
      body.slot_type &&
      ["lecture", "sessional", "tutorial", "break", "other"].includes(body.slot_type)
        ? String(body.slot_type)
        : matchedCourse?.type === "sessional"
        ? "sessional"
        : "lecture";

    const res = db
      .prepare(
        `INSERT INTO routine_slots (
          term_id, day_of_week, start_time, end_time, course_id,
          course_code_raw, slot_type, room, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        activeTerm.id,
        dayOfWeek,
        startTime,
        endTime,
        matchedCourseId,
        rawCode || matchedCourse?.code || "Class",
        slotType,
        String(body.room || "").trim(),
        String(body.notes || "").trim()
      );

    const created = db
      .prepare(
        `SELECT r.*, c.title AS course_title, c.color AS course_color
         FROM routine_slots r
         LEFT JOIN courses c ON c.id = r.course_id
         WHERE r.id = ?`
      )
      .get(Number(res.lastInsertRowid));

    return NextResponse.json({ slot: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/routine error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create routine slot" },
      { status: 500 }
    );
  }
}
