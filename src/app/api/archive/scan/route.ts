import { NextResponse } from "next/server";
import { scanLocalSeniorArchiveFolders } from "@/lib/archive-scanner";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = getDb();
    const activeTerm = db
      .prepare("SELECT id FROM terms WHERE is_active = 1 LIMIT 1")
      .get() as { id: number } | undefined;

    if (!activeTerm) {
      return NextResponse.json({ totalSeniorArchiveFiles: 0, byCourse: [] });
    }

    const byCourse = db
      .prepare(
        `SELECT c.id AS courseId, c.code AS courseCode, COUNT(m.id) AS count
         FROM courses c
         LEFT JOIN materials m ON m.course_id = c.id AND m.source_scope = 'senior_archive'
         WHERE c.term_id = ?
         GROUP BY c.id
         ORDER BY c.code ASC`
      )
      .all(activeTerm.id) as Array<{ courseId: number; courseCode: string; count: number }>;

    const totalSeniorArchiveFiles = byCourse.reduce((s, r) => s + Number(r.count || 0), 0);
    return NextResponse.json({ totalSeniorArchiveFiles, byCourse });
  } catch (err) {
    console.error("GET /api/archive/scan error:", err);
    return NextResponse.json({ error: "Failed to read archive status" }, { status: 500 });
  }
}

export async function POST() {
  try {
    const report = scanLocalSeniorArchiveFolders();
    return NextResponse.json({ ok: true, report });
  } catch (err) {
    console.error("POST /api/archive/scan error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Local folder scan failed" },
      { status: 500 }
    );
  }
}
