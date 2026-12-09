import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = getDb();
    const today = new Date().toLocaleDateString("en-CA");
    const pins = db
      .prepare(
        "SELECT * FROM today_focus_pins WHERE plan_date = ? ORDER BY priority_order ASC, id ASC"
      )
      .all(today);
    return NextResponse.json({ plan_date: today, pins });
  } catch (err) {
    console.error("GET /api/focus-pins error:", err);
    return NextResponse.json({ error: "Failed to load Today's Top 3" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const body = await req.json();
    const today = new Date().toLocaleDateString("en-CA");
    const title = String(body.title || "").trim();

    if (!title) {
      return NextResponse.json({ error: "title is required" }, { status: 400 });
    }

    const existingCount = (
      db
        .prepare("SELECT COUNT(*) AS cnt FROM today_focus_pins WHERE plan_date = ?")
        .get(today) as { cnt: number }
    ).cnt;

    if (existingCount >= 3) {
      return NextResponse.json(
        { error: "Today's Top 3 is full (max 3 pinned priorities). Complete or remove one first." },
        { status: 400 }
      );
    }

    let courseCode = String(body.course_code || "").trim();
    const courseId = body.course_id ? Number(body.course_id) : null;
    if (courseId && !courseCode) {
      const c = db.prepare("SELECT code FROM courses WHERE id = ?").get(courseId) as
        | { code: string }
        | undefined;
      if (c) courseCode = c.code;
    }

    const res = db
      .prepare(
        `INSERT INTO today_focus_pins (plan_date, title, course_id, course_code, priority_order)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(today, title, courseId, courseCode, existingCount + 1);

    const pin = db
      .prepare("SELECT * FROM today_focus_pins WHERE id = ?")
      .get(Number(res.lastInsertRowid));

    return NextResponse.json({ pin }, { status: 201 });
  } catch (err) {
    console.error("POST /api/focus-pins error:", err);
    return NextResponse.json({ error: "Failed to pin priority" }, { status: 500 });
  }
}
