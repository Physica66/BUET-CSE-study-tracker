import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getDb, UPLOADS_DIR } from "@/lib/db";
import { runDigitizeHandwrittenFlashcards, toGeminiErrorResponse } from "@/lib/gemini";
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

    const contentType = req.headers.get("content-type") || "";

    // Bulk-save reviewed cards from JSON body
    if (contentType.includes("application/json")) {
      const body = await req.json();
      const cards = Array.isArray(body.cards) ? body.cards : [];
      const insert = db.prepare(
        `INSERT INTO recall_cards (course_id, topic_id, front, back, source_type, last_rating, interval_days, review_count, next_review_at)
         VALUES (?, ?, ?, ?, 'ai_generated', 'new', 0, 0, datetime('now'))`
      );
      let insertedCount = 0;
      for (const c of cards) {
        if (!c?.front?.trim() || !c?.back?.trim()) continue;
        insert.run(topic.course_id, tid, String(c.front).trim(), String(c.back).trim());
        insertedCount++;
      }
      return NextResponse.json({ ok: true, insertedCount }, { status: 201 });
    }

    // Multipart upload: save image to ./data/uploads/ and extract cards with Gemini 4 Hydrogen
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const autoSave = String(formData.get("auto_save") || "false") === "true";

    if (!file) {
      return NextResponse.json({ error: "Handwritten image file is required" }, { status: 400 });
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const mimeType = resolveImageMime(file);

    const safeCourseFolder = course.code.replace(/[^a-zA-Z0-9_-]/g, "_");
    const destDir = path.join(UPLOADS_DIR, safeCourseFolder);
    if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });

    const ext = path.extname(file.name) || ".jpg";
    const filename = `flashcards-${Date.now()}-${crypto.randomBytes(3).toString("hex")}${ext}`;
    const relPath = path.join(safeCourseFolder, filename);
    fs.writeFileSync(path.join(UPLOADS_DIR, relPath), bytes);

    const extracted = await runDigitizeHandwrittenFlashcards(course, topic, bytes, mimeType);

    let insertedCount = 0;
    if (autoSave && extracted.cards.length > 0) {
      const insert = db.prepare(
        `INSERT INTO recall_cards (course_id, topic_id, front, back, source_type, last_rating, interval_days, review_count, next_review_at)
         VALUES (?, ?, ?, ?, 'ai_generated', 'new', 0, 0, datetime('now'))`
      );
      for (const c of extracted.cards) {
        if (!c.front?.trim() || !c.back?.trim()) continue;
        insert.run(topic.course_id, tid, c.front.trim(), c.back.trim());
        insertedCount++;
      }
    }

    return NextResponse.json({
      ok: true,
      saved_path: `./data/uploads/${relPath}`,
      transcript: extracted.transcript,
      cards: extracted.cards,
      insertedCount,
    });
  } catch (err) {
    console.error("POST /api/topics/[topicId]/recall-cards/from-image error:", err);
    return toGeminiErrorResponse(err, "Failed to digitize flashcards");
  }
}
