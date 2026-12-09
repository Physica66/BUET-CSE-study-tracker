import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getDb, UPLOADS_DIR } from "@/lib/db";
import { getLastGeminiRunMeta, runGradeHandwrittenQuestionAnswer, toGeminiErrorResponse } from "@/lib/gemini";
import type { ConfidenceLevel, Course, TermFinalQuestion } from "@/lib/types";

export const dynamic = "force-dynamic";

function resolveMime(file: File): string {
  if (file.type) return file.type;
  const ext = path.extname(file.name).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".heic" || ext === ".heif") return "image/heic";
  if (ext === ".pdf") return "application/pdf";
  return "image/jpeg";
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ questionId: string }> }
) {
  try {
    const { questionId } = await context.params;
    const qid = Number(questionId);
    const db = getDb();

    const question = db
      .prepare("SELECT * FROM questions WHERE id = ?")
      .get(qid) as unknown as TermFinalQuestion | undefined;
    if (!question) {
      return NextResponse.json({ error: "Question not found" }, { status: 404 });
    }

    const course = db
      .prepare("SELECT * FROM courses WHERE id = ?")
      .get(question.course_id) as unknown as Course;

    const formData = await req.formData();
    const files = formData.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
    const singleFile = formData.get("file");
    if (files.length === 0 && singleFile instanceof File && singleFile.size > 0) {
      files.push(singleFile);
    }

    if (files.length === 0) {
      return NextResponse.json(
        { error: "Please upload at least one handwritten answer image." },
        { status: 400 }
      );
    }

    const rawConf = String(formData.get("confidence") || "unsure");
    const confidence: ConfidenceLevel =
      rawConf === "guessing" || rawConf === "confident" ? rawConf : "unsure";

    const safeCourseFolder = course.code.replace(/[^a-zA-Z0-9_-]/g, "_");
    const destDir = path.join(UPLOADS_DIR, safeCourseFolder);
    if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });

    const savedPaths: string[] = [];
    const imageParts: Array<{ bytes: Buffer; mimeType: string }> = [];

    for (const file of files.slice(0, 4)) {
      const bytes = Buffer.from(await file.arrayBuffer());
      const mimeType = resolveMime(file);
      const ext = path.extname(file.name) || ".jpg";
      const fname = `q${qid}-ans-${Date.now()}-${crypto.randomBytes(3).toString("hex")}${ext}`;
      const relPath = path.join(safeCourseFolder, fname);
      fs.writeFileSync(path.join(UPLOADS_DIR, relPath), bytes);
      savedPaths.push(`./data/uploads/${relPath}`);
      imageParts.push({ bytes, mimeType });
    }

    const grade = await runGradeHandwrittenQuestionAnswer(
      course,
      question,
      imageParts,
      confidence
    );

    const meta = getLastGeminiRunMeta();

    return NextResponse.json({
      ok: true,
      saved_paths: savedPaths,
      confidence,
      grade,
      model_used: meta.model_used,
      fallback_used: meta.fallback_used,
    });
  } catch (err) {
    console.error("POST /api/questions/[questionId]/grade-handwritten error:", err);
    return toGeminiErrorResponse(err, "Failed to grade handwritten answer");
  }
}
