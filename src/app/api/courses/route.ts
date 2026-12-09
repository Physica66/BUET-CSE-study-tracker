import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const body = await req.json();
    const { term_id, code, title, type = "theory", credits = 3.0, old_equivalent = null, color = "#9B1C24", syllabus_raw = "" } = body;

    if (!term_id || !code || !title) {
      return NextResponse.json({ error: "term_id, code, and title are required" }, { status: 400 });
    }

    const res = db
      .prepare(
        `INSERT INTO courses (term_id, code, title, type, credits, hours_per_week, old_equivalent, color, syllabus_raw)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        Number(term_id),
        String(code).trim().toUpperCase(),
        String(title).trim(),
        type === "sessional" ? "sessional" : "theory",
        Number(credits) || 3.0,
        type === "sessional" ? 3.0 : 3.0,
        old_equivalent ? String(old_equivalent).trim() : null,
        String(color || "#9B1C24"),
        String(syllabus_raw || "")
      );

    return NextResponse.json({ id: Number(res.lastInsertRowid) }, { status: 201 });
  } catch (err) {
    console.error("POST /api/courses error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create course" },
      { status: 500 }
    );
  }
}
