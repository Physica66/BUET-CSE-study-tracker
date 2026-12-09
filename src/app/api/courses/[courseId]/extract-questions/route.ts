import { NextRequest, NextResponse } from "next/server";
import { scanLocalSeniorArchiveFolders } from "@/lib/archive-scanner";
import { getDb } from "@/lib/db";
import { getGeminiConfig } from "@/lib/gemini";
import {
  extractQuestionsAndSolutionsBatch,
  getUnextractedQuestionMaterials,
} from "@/lib/question-extractor";
import type { Course } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * GET /api/courses/[courseId]/extract-questions
 * Returns the prioritized sequential queue of unextracted PDFs/images WITH exact page counts
 * and page-range chunks (or inspects a single ?materialId=<id> to return its page chunks!).
 */
export async function GET(
  req: NextRequest,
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

    const materialIdParam = req.nextUrl.searchParams.get("materialId");
    const materialId = materialIdParam ? Number(materialIdParam) : null;
    const limit = Math.min(Number(req.nextUrl.searchParams.get("limit") || 10), 40);
    const includeSenior = req.nextUrl.searchParams.get("includeSenior") !== "false";

    if (!materialId) {
      scanLocalSeniorArchiveFolders();
    }

    const queue = getUnextractedQuestionMaterials({
      courseId: cid,
      materialId,
      includeSenior,
      limit,
    });

    return NextResponse.json({
      ok: true,
      courseCode: course.code,
      queue,
      totalQueued: queue.length,
    });
  } catch (err) {
    console.error("GET /api/courses/[courseId]/extract-questions error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to inspect extraction queue" },
      { status: 500 }
    );
  }
}

export async function POST(
  req: NextRequest,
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

    let body: {
      materialId?: number;
      maxFiles?: number;
      includeSenior?: boolean;
      forceReextract?: boolean;
      strictPrimary?: boolean;
      startPage?: number;
      endPage?: number;
      isFinalChunk?: boolean;
    } = {};
    try {
      body = await req.json();
    } catch {
      // Optional body
    }

    const geminiConfigured = Boolean(getGeminiConfig().apiKey);
    if (!geminiConfigured) {
      return NextResponse.json(
        { error: "Gemini API key not configured. Open Settings to add your key." },
        { status: 400 }
      );
    }

    if (!body.materialId) {
      scanLocalSeniorArchiveFolders();
    }

    const report = await extractQuestionsAndSolutionsBatch({
      courseId: cid,
      materialId: body.materialId ? Number(body.materialId) : null,
      maxFiles: body.materialId ? 1 : Number(body.maxFiles ?? 1),
      includeSenior: body.includeSenior !== false,
      forceReextract: Boolean(body.forceReextract || body.materialId),
      strictPrimary: Boolean(body.strictPrimary),
      startPage: body.startPage ? Number(body.startPage) : null,
      endPage: body.endPage ? Number(body.endPage) : null,
      isFinalChunk: typeof body.isFinalChunk === "boolean" ? body.isFinalChunk : undefined,
      delayBetweenFilesMs: 1400,
    });

    const modelSuffix = report.modelUsed
      ? ` via ${report.modelUsed}${report.usedFallback ? " (fallback)" : ""}`
      : "";

    const firstError = report.details.find((d) => d.status === "error");
    const firstChunkLabel = report.details[0]?.chunkLabel ? ` [${report.details[0].chunkLabel}]` : "";

    const summary =
      report.filesProcessed > 0
        ? `${course.code}${firstChunkLabel}: Extracted +${report.questionsAdded} topic-indexed Qs, paired ${report.solutionsPaired} solutions${
            report.figuresRendered > 0
              ? `, rendered ${report.figuresRendered} figure${report.figuresRendered === 1 ? "" : "s"}`
              : ""
          }${
            report.tablesExtracted > 0
              ? `, ${report.tablesExtracted} table${report.tablesExtracted === 1 ? "" : "s"}`
              : ""
          }${modelSuffix} (${report.remainingQuestionFiles} PDFs remaining).`
        : firstError
        ? firstError.note ||
          "Model is experiencing high demand right now; please retry or switch models in Settings."
        : `All eligible question & solution files in ${course.code} have already been extracted.`;

    return NextResponse.json({
      ok: report.filesProcessed > 0 || !firstError,
      summary,
      model_used: report.modelUsed,
      used_fallback: Boolean(report.usedFallback),
      fallback_used: Boolean(report.usedFallback),
      isHighDemand: Boolean(report.isHighDemand),
      error: report.filesProcessed === 0 && firstError ? firstError.note : undefined,
      report,
      details: report.details.map((d) => ({
        ...d,
        error: d.note,
      })),
    });
  } catch (err) {
    console.error("POST /api/courses/[courseId]/extract-questions error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Question extraction failed" },
      { status: 500 }
    );
  }
}
