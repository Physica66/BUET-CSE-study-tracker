import { NextRequest, NextResponse } from "next/server";
import { getDb, getSetting } from "@/lib/db";
import { runExtractTopicFormulas, toGeminiErrorResponse } from "@/lib/gemini";
import type { Course, Material, Topic } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ topicId: string }> }
) {
  try {
    const { topicId } = await context.params;
    const tid = Number(topicId);
    const db = getDb();

    const topic = db
      .prepare("SELECT * FROM topics WHERE id = ?")
      .get(tid) as unknown as Topic | undefined;
    if (!topic) {
      return NextResponse.json({ error: "Topic not found" }, { status: 404 });
    }

    const course = db
      .prepare("SELECT * FROM courses WHERE id = ?")
      .get(topic.course_id) as unknown as Course;

    const includeSenior = getSetting("include_senior_archive_in_ai") === "1";
    const topicMaterials = db
      .prepare(
        `SELECT * FROM materials
         WHERE topic_id = ?
           ${includeSenior ? "" : "AND COALESCE(source_scope, 'current_batch') = 'current_batch'"}
         ORDER BY created_at DESC`
      )
      .all(tid) as unknown as Material[];

    const extracted = await runExtractTopicFormulas(course, topic, topicMaterials);

    const existingTitles = new Set(
      (
        db
          .prepare("SELECT LOWER(title) AS t FROM topic_formulas WHERE topic_id = ?")
          .all(tid) as Array<{ t: string }>
      ).map((r) => r.t)
    );

    const insert = db.prepare(
      `INSERT INTO topic_formulas (course_id, topic_id, title, formula_latex, conditions_or_notes, source_material_id)
       VALUES (?, ?, ?, ?, ?, ?)`
    );

    let insertedCount = 0;
    for (const f of extracted) {
      if (!f.title?.trim() || !f.formula_latex?.trim()) continue;
      if (existingTitles.has(f.title.trim().toLowerCase())) continue;
      insert.run(
        topic.course_id,
        tid,
        f.title.trim(),
        f.formula_latex.trim(),
        String(f.conditions_or_notes || "").trim(),
        f.source_material_id ?? null
      );
      existingTitles.add(f.title.trim().toLowerCase());
      insertedCount++;
    }

    const formulas = db
      .prepare(
        `SELECT f.*, m.title AS source_material_title
         FROM topic_formulas f
         LEFT JOIN materials m ON m.id = f.source_material_id
         WHERE f.topic_id = ?
         ORDER BY f.id ASC`
      )
      .all(tid);

    return NextResponse.json({ ok: true, insertedCount, formulas }, { status: 201 });
  } catch (err) {
    console.error("POST /api/topics/[topicId]/formulas/extract error:", err);
    return toGeminiErrorResponse(err, "Failed to extract formulas");
  }
}
