import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { runSynthesizeArchiveStrategy, toGeminiErrorResponse } from "@/lib/gemini";
import type { Course, Material } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ courseId: string }> }
) {
  try {
    const { courseId } = await context.params;
    const cid = Number(courseId);
    const db = getDb();

    const course = db
      .prepare("SELECT * FROM courses WHERE id = ?")
      .get(cid) as unknown as Course | undefined;
    if (!course) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    const seniorMats = db
      .prepare(
        `SELECT * FROM materials
         WHERE course_id = ? AND source_scope = 'senior_archive'
         ORDER BY
           CASE archive_category
             WHEN 'senior_review' THEN 0
             WHEN 'course_plan' THEN 1
             WHEN 'course_outline' THEN 2
             ELSE 3
           END, id ASC`
      )
      .all(cid) as unknown as Material[];

    if (seniorMats.length === 0) {
      return NextResponse.json(
        { error: "No Senior Archive files scanned for this course yet. Run Local Folder Scan first." },
        { status: 400 }
      );
    }

    const strategyDocs = seniorMats.filter((m) =>
      ["senior_review", "course_outline", "course_plan"].includes(m.archive_category || "")
    );

    const instMap = new Map<string, number>();
    const catCounts: Record<string, number> = {};
    const links: Array<{ title: string; path: string }> = [];

    for (const m of seniorMats) {
      const cat = m.archive_category || "other";
      catCounts[cat] = (catCounts[cat] || 0) + 1;
      if (m.instructor_tag) {
        instMap.set(m.instructor_tag, (instMap.get(m.instructor_tag) || 0) + 1);
      }
      if (cat === "link_list") {
        links.push({ title: m.title, path: m.file_path });
      }
    }

    const instructorCounts = Array.from(instMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([instructor, slide_count]) => ({ instructor, slide_count }));

    const result = await runSynthesizeArchiveStrategy(
      course,
      strategyDocs.length > 0 ? strategyDocs : seniorMats.slice(0, 2),
      instructorCounts,
      catCounts
    );

    db.prepare(
      `INSERT INTO course_archive_strategies (course_id, strategy_md, instructor_notes_json, links_json, scanned_file_count, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(course_id) DO UPDATE SET
         strategy_md = excluded.strategy_md,
         instructor_notes_json = excluded.instructor_notes_json,
         links_json = excluded.links_json,
         scanned_file_count = excluded.scanned_file_count,
         updated_at = datetime('now')`
    ).run(
      cid,
      result.strategy_md,
      JSON.stringify(result.instructor_notes),
      JSON.stringify(links),
      seniorMats.length
    );

    const row = db
      .prepare("SELECT * FROM course_archive_strategies WHERE course_id = ?")
      .get(cid) as {
      id: number;
      course_id: number;
      strategy_md: string;
      instructor_notes_json: string;
      links_json: string;
      scanned_file_count: number;
      updated_at: string;
    };

    return NextResponse.json({
      ok: true,
      strategy: {
        id: row.id,
        course_id: row.course_id,
        strategy_md: row.strategy_md,
        instructor_notes: JSON.parse(row.instructor_notes_json || "[]"),
        links: JSON.parse(row.links_json || "[]"),
        scanned_file_count: row.scanned_file_count,
        updated_at: row.updated_at,
      },
    });
  } catch (err) {
    console.error("POST /api/courses/[courseId]/strategy error:", err);
    return toGeminiErrorResponse(err, "Failed to synthesize senior archive strategy");
  }
}
