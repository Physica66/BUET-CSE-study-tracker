import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getDb, UPLOADS_DIR } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const formData = await req.formData();

    const file = formData.get("file") as File | null;
    const courseId = Number(formData.get("course_id"));
    const topicIdRaw = formData.get("topic_id");
    const topicId = topicIdRaw && String(topicIdRaw).trim() ? Number(topicIdRaw) : null;
    const kind = String(formData.get("kind") || "slide");
    const title = String(formData.get("title") || file?.name || "Untitled Material").trim();
    const lectureNumber = formData.get("lecture_number")
      ? String(formData.get("lecture_number")).trim() || null
      : null;
    const versionTag = formData.get("version_tag")
      ? String(formData.get("version_tag")).trim() || null
      : null;

    if (!file || !courseId) {
      return NextResponse.json(
        { error: "file and course_id are required" },
        { status: 400 }
      );
    }

    const course = db
      .prepare("SELECT id, code FROM courses WHERE id = ?")
      .get(courseId) as { id: number; code: string } | undefined;

    if (!course) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    const safeCourseFolder = course.code.replace(/[^a-zA-Z0-9_-]/g, "_");
    const destDir = path.join(UPLOADS_DIR, safeCourseFolder);
    if (!fs.existsSync(destDir)) {
      fs.mkdirSync(destDir, { recursive: true });
    }

    const ext = path.extname(file.name) || "";
    const base = path
      .basename(file.name, ext)
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .slice(0, 48);
    const filename = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}-${base}${ext}`;
    const relPath = path.join(safeCourseFolder, filename);
    const absPath = path.join(UPLOADS_DIR, relPath);

    const bytes = Buffer.from(await file.arrayBuffer());
    fs.writeFileSync(absPath, bytes);

    const mimeType =
      file.type ||
      (ext.toLowerCase() === ".pdf"
        ? "application/pdf"
        : ext.toLowerCase().match(/\.(png|jpg|jpeg|webp)$/)
        ? `image/${ext.slice(1).toLowerCase().replace("jpg", "jpeg")}`
        : "application/octet-stream");

    const res = db
      .prepare(
        `INSERT INTO materials (
          course_id, topic_id, title, kind, lecture_number, version_tag,
          file_path, mime_type, file_size
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        courseId,
        topicId,
        title,
        kind,
        lectureNumber,
        versionTag,
        relPath,
        mimeType,
        bytes.length
      );

    // Auto-advance topic note stage if a handwritten note is tagged to a topic
    if (topicId && kind === "handwritten_note") {
      db.prepare("UPDATE topics SET stage_note_added = 1, updated_at = datetime('now') WHERE id = ?").run(
        topicId
      );
    }

    const created = db
      .prepare(
        `SELECT m.*, t.title AS topic_title
         FROM materials m
         LEFT JOIN topics t ON t.id = m.topic_id
         WHERE m.id = ?`
      )
      .get(Number(res.lastInsertRowid));

    return NextResponse.json({ material: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/materials error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to upload material" },
      { status: 500 }
    );
  }
}
