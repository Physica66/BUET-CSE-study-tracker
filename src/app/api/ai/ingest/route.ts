import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { runAutoIngest, toGeminiErrorResponse } from "@/lib/gemini";
import type { Course, Material, Topic } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const { materialId, applyUpdates = true } = await req.json();

    if (!materialId) {
      return NextResponse.json({ error: "materialId is required" }, { status: 400 });
    }

    const material = db
      .prepare("SELECT * FROM materials WHERE id = ?")
      .get(Number(materialId)) as unknown as Material | undefined;

    if (!material) {
      return NextResponse.json({ error: "Material not found" }, { status: 404 });
    }

    const course = db
      .prepare("SELECT * FROM courses WHERE id = ?")
      .get(material.course_id) as unknown as Course;

    const topics = db
      .prepare("SELECT * FROM topics WHERE course_id = ? ORDER BY sort_order ASC")
      .all(material.course_id) as unknown as Topic[];

    const result = await runAutoIngest(course, topics, material);

    if (applyUpdates) {
      const validTopicIds = new Set(topics.map((t) => t.id));
      const firstValidTopicId =
        result.matched_topic_ids.find((tid) => validTopicIds.has(tid)) ?? material.topic_id;

      db.prepare(
        `UPDATE materials
         SET topic_id = COALESCE(?, topic_id),
             lecture_number = COALESCE(lecture_number, ?),
             version_tag = COALESCE(version_tag, ?),
             ai_summary = ?,
             ai_tags_json = ?
         WHERE id = ?`
      ).run(
        firstValidTopicId ?? null,
        result.suggested_lecture_number ?? null,
        result.suggested_version_tag ?? null,
        result.summary,
        JSON.stringify({
          matched_topic_ids: result.matched_topic_ids,
          matched_topic_names: result.matched_topic_names,
          key_concepts: result.key_concepts,
        }),
        material.id
      );
    }

    return NextResponse.json({ result });
  } catch (err) {
    console.error("POST /api/ai/ingest error:", err);
    return toGeminiErrorResponse(err, "Auto-ingest failed");
  }
}
