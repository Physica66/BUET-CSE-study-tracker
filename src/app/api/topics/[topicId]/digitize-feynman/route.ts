import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getDb, UPLOADS_DIR } from "@/lib/db";
import { runDigitizeHandwrittenFeynman, toGeminiErrorResponse } from "@/lib/gemini";
import type { Course, Topic } from "@/lib/types";

export const dynamic = "force-dynamic";

function resolveImageMime(file: File): string {
  if (file.type) return file.type;
  const ext = path.extname(file.name).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".heic" || ext === ".heif") return "image/heic";
  return "image/jpeg";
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
      .prepare("SELECT * FROM topics WHERE id = ?")
      .get(tid) as unknown as Topic | undefined;
    if (!topic) {
      return NextResponse.json({ error: "Topic not found" }, { status: 404 });
    }

    const course = db
      .prepare("SELECT * FROM courses WHERE id = ?")
      .get(topic.course_id) as unknown as Course;

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ error: "Handwritten image file is required" }, { status: 400 });
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const mimeType = resolveImageMime(file);

    // Save original handwritten image in ./data/uploads/<courseCode>/
    const safeCourseFolder = course.code.replace(/[^a-zA-Z0-9_-]/g, "_");
    const destDir = path.join(UPLOADS_DIR, safeCourseFolder);
    if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });

    const ext = path.extname(file.name) || ".jpg";
    const filename = `feynman-${Date.now()}-${crypto.randomBytes(3).toString("hex")}${ext}`;
    const relPath = path.join(safeCourseFolder, filename);
    fs.writeFileSync(path.join(UPLOADS_DIR, relPath), bytes);

    const digitized = await runDigitizeHandwrittenFeynman(course, topic, bytes, mimeType);

    return NextResponse.json({
      ok: true,
      saved_path: `./data/uploads/${relPath}`,
      digitized_text: digitized.digitized_text,
      detected_elements: digitized.detected_elements,
    });
  } catch (err) {
    console.error("POST /api/topics/[topicId]/digitize-feynman error:", err);
    return toGeminiErrorResponse(err, "Failed to digitize handwritten image");
  }
}
