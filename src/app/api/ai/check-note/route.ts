import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { runNoteChecker, toGeminiErrorResponse } from "@/lib/gemini";
import type { Course, Material, Topic } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const { courseId, noteMaterialId, referenceSlideId, topicId, customQuestion } =
      await req.json();

    if (!courseId || !noteMaterialId) {
      return NextResponse.json(
        { error: "courseId and noteMaterialId are required" },
        { status: 400 }
      );
    }

    const course = db
      .prepare("SELECT * FROM courses WHERE id = ?")
      .get(Number(courseId)) as unknown as Course | undefined;

    const noteMaterial = db
      .prepare("SELECT * FROM materials WHERE id = ?")
      .get(Number(noteMaterialId)) as unknown as Material | undefined;

    if (!course || !noteMaterial) {
      return NextResponse.json({ error: "Course or note file not found" }, { status: 404 });
    }

    const referenceSlide = referenceSlideId
      ? ((db
          .prepare("SELECT * FROM materials WHERE id = ?")
          .get(Number(referenceSlideId)) as unknown as Material | undefined) ?? null)
      : null;

    const focusTopic = topicId
      ? ((db
          .prepare("SELECT * FROM topics WHERE id = ?")
          .get(Number(topicId)) as unknown as Topic | undefined) ?? null)
      : null;

    const result = await runNoteChecker(
      course,
      noteMaterial,
      referenceSlide,
      focusTopic,
      customQuestion
    );

    return NextResponse.json({ result });
  } catch (err) {
    console.error("POST /api/ai/check-note error:", err);
    return toGeminiErrorResponse(err, "Note check failed");
  }
}
