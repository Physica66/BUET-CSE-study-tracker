import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ courseId: string }> }
) {
  try {
    const { courseId } = await context.params;
    const db = getDb();
    const debriefs = db
      .prepare("SELECT * FROM post_eval_debriefs WHERE course_id = ? ORDER BY eval_date DESC, id DESC")
      .all(Number(courseId));
    return NextResponse.json({ debriefs });
  } catch (err) {
    console.error("GET /api/courses/[courseId]/debriefs error:", err);
    return NextResponse.json({ error: "Failed to load debriefs" }, { status: 500 });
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

    const title = String(body.title || "").trim();
    if (!title) {
      return NextResponse.json({ error: "title is required" }, { status: 400 });
    }

    const res = db
      .prepare(
        `INSERT INTO post_eval_debriefs (
          course_id, eval_type, title, eval_date, score_obtained, score_total,
          surprises, time_traps, followup_topics, action_plan
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        cid,
        String(body.eval_type || "ct"),
        title,
        String(body.eval_date || new Date().toLocaleDateString("en-CA")),
        body.score_obtained !== "" && body.score_obtained !== null && body.score_obtained !== undefined
          ? Number(body.score_obtained)
          : null,
        body.score_total !== "" && body.score_total !== null && body.score_total !== undefined
          ? Number(body.score_total)
          : null,
        String(body.surprises || "").trim(),
        String(body.time_traps || "").trim(),
        String(body.followup_topics || "").trim(),
        String(body.action_plan || "").trim()
      );

    const debrief = db
      .prepare("SELECT * FROM post_eval_debriefs WHERE id = ?")
      .get(Number(res.lastInsertRowid));

    return NextResponse.json({ debrief }, { status: 201 });
  } catch (err) {
    console.error("POST /api/courses/[courseId]/debriefs error:", err);
    return NextResponse.json({ error: "Failed to save debrief" }, { status: 500 });
  }
}
