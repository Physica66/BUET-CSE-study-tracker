import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const body = await req.json();
    const { course_id, module_group = "General", title, description = "" } = body;

    if (!course_id || !title) {
      return NextResponse.json({ error: "course_id and title are required" }, { status: 400 });
    }

    const maxRow = db
      .prepare("SELECT COALESCE(MAX(sort_order), 0) as m FROM topics WHERE course_id = ?")
      .get(Number(course_id)) as { m: number };

    const res = db
      .prepare(
        `INSERT INTO topics (course_id, module_group, title, description, sort_order)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(
        Number(course_id),
        String(module_group).trim() || "General",
        String(title).trim(),
        String(description).trim(),
        maxRow.m + 1
      );

    const created = db
      .prepare("SELECT * FROM topics WHERE id = ?")
      .get(Number(res.lastInsertRowid));

    return NextResponse.json({ topic: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/topics error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create topic" },
      { status: 500 }
    );
  }
}
