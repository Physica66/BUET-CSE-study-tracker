import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { runRoutineUploadParse, toGeminiErrorResponse } from "@/lib/gemini";
import type { Course, DayOfWeek, RoutineSlotType } from "@/lib/types";

export const dynamic = "force-dynamic";

const DAY_MAP: Record<string, DayOfWeek> = {
  sun: "Sunday",
  sunday: "Sunday",
  mon: "Monday",
  monday: "Monday",
  tue: "Tuesday",
  tues: "Tuesday",
  tuesday: "Tuesday",
  wed: "Wednesday",
  wednesday: "Wednesday",
  thu: "Thursday",
  thur: "Thursday",
  thurs: "Thursday",
  thursday: "Thursday",
  fri: "Friday",
  friday: "Friday",
  sat: "Saturday",
  saturday: "Saturday",
};

function normalizeDay(raw: string): DayOfWeek | null {
  const key = raw.trim().toLowerCase().replace(/[^a-z]/g, "");
  return DAY_MAP[key] || null;
}

function normalizeTime(raw: string): string {
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return "08:00";
  const h = Math.min(23, Math.max(0, Number(m[1])));
  const min = Math.min(59, Math.max(0, Number(m[2])));
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

function normalizeCode(code: string) {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function matchCourse(courses: Course[], rawCode: string): Course | null {
  const norm = normalizeCode(rawCode);
  if (!norm) return null;
  for (const c of courses) {
    if (normalizeCode(c.code) === norm) return c;
    if (c.old_equivalent && normalizeCode(c.old_equivalent) === norm) return c;
  }
  for (const c of courses) {
    if (norm.includes(normalizeCode(c.code))) return c;
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const replaceExisting = String(formData.get("replace_existing") || "true") === "true";

    if (!file) {
      return NextResponse.json({ error: "Routine image or PDF file is required" }, { status: 400 });
    }

    const activeTerm = db
      .prepare("SELECT id FROM terms WHERE is_active = 1 LIMIT 1")
      .get() as { id: number } | undefined;

    if (!activeTerm) {
      return NextResponse.json({ error: "No active term found" }, { status: 400 });
    }

    const courses = db
      .prepare("SELECT * FROM courses WHERE term_id = ?")
      .all(activeTerm.id) as unknown as Course[];

    const bytes = Buffer.from(await file.arrayBuffer());
    const mimeType =
      file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/png");

    const parsed = await runRoutineUploadParse(bytes, mimeType, courses);

    if (replaceExisting && parsed.slots.length > 0) {
      db.prepare("DELETE FROM routine_slots WHERE term_id = ?").run(activeTerm.id);
    }

    const insert = db.prepare(`
      INSERT INTO routine_slots (
        term_id, day_of_week, start_time, end_time, course_id,
        course_code_raw, slot_type, room, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    let insertedCount = 0;
    for (const s of parsed.slots) {
      const day = normalizeDay(s.day_of_week);
      if (!day) continue;
      const matched = matchCourse(courses, s.course_code_raw || "");
      const validTypes: RoutineSlotType[] = ["lecture", "sessional", "tutorial", "break", "other"];
      const slotType: RoutineSlotType = validTypes.includes(s.slot_type)
        ? s.slot_type
        : matched?.type === "sessional"
        ? "sessional"
        : "lecture";

      insert.run(
        activeTerm.id,
        day,
        normalizeTime(s.start_time),
        normalizeTime(s.end_time),
        matched?.id ?? null,
        matched?.code || String(s.course_code_raw || "Class").trim(),
        slotType,
        String(s.room || "").trim(),
        String(s.notes || "").trim()
      );
      insertedCount++;
    }

    const slots = db
      .prepare(
        `SELECT r.*, c.title AS course_title, c.color AS course_color
         FROM routine_slots r
         LEFT JOIN courses c ON c.id = r.course_id
         WHERE r.term_id = ?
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
      .all(activeTerm.id);

    return NextResponse.json({
      ok: true,
      insertedCount,
      notes: parsed.notes,
      slots,
    });
  } catch (err) {
    console.error("POST /api/routine/upload error:", err);
    return toGeminiErrorResponse(err, "Failed to parse routine");
  }
}
