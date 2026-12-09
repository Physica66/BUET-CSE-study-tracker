import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getDb, UPLOADS_DIR } from "@/lib/db";
import { runGradeModelTestAttempt, toGeminiErrorResponse } from "@/lib/gemini";
import type { Course, ExamHubType, ModelTestPayload, ModelTestRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ courseId: string; testId: string }> }
) {
  try {
    const { courseId, testId } = await context.params;
    const cid = Number(courseId);
    const tid = Number(testId);
    const db = getDb();

    const course = db
      .prepare("SELECT * FROM courses WHERE id = ?")
      .get(cid) as unknown as Course | undefined;

    const testRow = db
      .prepare("SELECT * FROM model_tests WHERE id = ? AND course_id = ?")
      .get(tid, cid) as
      | {
          id: number;
          course_id: number;
          hub_type: ExamHubType;
          title: string;
          duration_minutes: number;
          total_marks: number;
          selected_topic_ids_json: string;
          test_json: string;
          created_at: string;
        }
      | undefined;

    if (!course || !testRow) {
      return NextResponse.json({ error: "Model test not found" }, { status: 404 });
    }

    const modelTest: ModelTestRecord = {
      id: testRow.id,
      course_id: testRow.course_id,
      hub_type: testRow.hub_type,
      title: testRow.title,
      duration_minutes: testRow.duration_minutes,
      total_marks: testRow.total_marks,
      selected_topic_ids: JSON.parse(testRow.selected_topic_ids_json || "[]"),
      test: JSON.parse(testRow.test_json) as ModelTestPayload,
      created_at: testRow.created_at,
    };

    const formData = await req.formData();
    const answersJson = String(formData.get("student_answers_json") || "{}");
    const studentAnswers = JSON.parse(answersJson) as Record<string, string>;
    const timeSpent = Number(formData.get("time_spent_seconds") || 0);
    const rawConf = String(formData.get("confidence") || "unsure");
    const confidence =
      rawConf === "guessing" || rawConf === "confident" ? rawConf : "unsure";
    const file = formData.get("solution_file") as File | null;

    let savedRelPath: string | null = null;
    let solutionBytes: Buffer | null = null;
    let solutionMime: string | null = null;

    if (file && file.size > 0) {
      solutionBytes = Buffer.from(await file.arrayBuffer());
      solutionMime = file.type || "image/jpeg";
      const safeFolder = course.code.replace(/[^a-zA-Z0-9_-]/g, "_");
      const destDir = path.join(UPLOADS_DIR, safeFolder);
      if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
      const ext = path.extname(file.name) || ".jpg";
      const fname = `attempt-${tid}-${Date.now()}-${crypto.randomBytes(3).toString("hex")}${ext}`;
      savedRelPath = path.join(safeFolder, fname);
      fs.writeFileSync(path.join(UPLOADS_DIR, savedRelPath), solutionBytes);
    }

    const feedback = await runGradeModelTestAttempt(
      course,
      modelTest,
      studentAnswers,
      solutionBytes,
      solutionMime
    );

    const res = db
      .prepare(
        `INSERT INTO model_test_attempts (
          model_test_id, course_id, time_spent_seconds, student_answers_json,
          solution_image_path, ai_feedback_json, score_obtained, confidence
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        tid,
        cid,
        timeSpent,
        JSON.stringify(studentAnswers),
        savedRelPath,
        JSON.stringify(feedback),
        feedback.estimated_score,
        confidence
      );

    return NextResponse.json(
      {
        attempt: {
          id: Number(res.lastInsertRowid),
          model_test_id: tid,
          course_id: cid,
          time_spent_seconds: timeSpent,
          student_answers: studentAnswers,
          solution_image_path: savedRelPath,
          ai_feedback: feedback,
          score_obtained: feedback.estimated_score,
          confidence,
          created_at: new Date().toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/courses/[courseId]/model-tests/[testId]/attempt error:", err);
    return toGeminiErrorResponse(err, "Failed to grade model test attempt");
  }
}
