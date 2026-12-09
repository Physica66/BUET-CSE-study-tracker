import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ topicId: string }> }
) {
  try {
    const { topicId } = await context.params;
    const db = getDb();
    const formulas = db
      .prepare(
        `SELECT f.*, m.title AS source_material_title
         FROM topic_formulas f
         LEFT JOIN materials m ON m.id = f.source_material_id
         WHERE f.topic_id = ?
         ORDER BY f.id ASC`
      )
      .all(Number(topicId));
    return NextResponse.json({ formulas });
  } catch (err) {
    console.error("GET /api/topics/[topicId]/formulas error:", err);
    return NextResponse.json({ error: "Failed to load formulas" }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ topicId: string }> }
) {
  try {
    const { topicId } = await context.params;
    const tid = Number(topicId);
    const db = getDb();

    const topic = db
      .prepare("SELECT id, course_id FROM topics WHERE id = ?")
      .get(tid) as { id: number; course_id: number } | undefined;
    if (!topic) {
      return NextResponse.json({ error: "Topic not found" }, { status: 404 });
    }

    const body = await req.json();
    const title = String(body.title || "").trim();
    const formulaLatex = String(body.formula_latex || "").trim();
    if (!title || !formulaLatex) {
      return NextResponse.json(
        { error: "title and formula_latex are required" },
        { status: 400 }
      );
    }

    const res = db
      .prepare(
        `INSERT INTO topic_formulas (course_id, topic_id, title, formula_latex, conditions_or_notes, source_material_id)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        topic.course_id,
        tid,
        title,
        formulaLatex,
        String(body.conditions_or_notes || "").trim(),
        body.source_material_id ? Number(body.source_material_id) : null
      );

    const formula = db
      .prepare(
        `SELECT f.*, m.title AS source_material_title
         FROM topic_formulas f
         LEFT JOIN materials m ON m.id = f.source_material_id
         WHERE f.id = ?`
      )
      .get(Number(res.lastInsertRowid));

    return NextResponse.json({ formula }, { status: 201 });
  } catch (err) {
    console.error("POST /api/topics/[topicId]/formulas error:", err);
    return NextResponse.json({ error: "Failed to create formula" }, { status: 500 });
  }
}
