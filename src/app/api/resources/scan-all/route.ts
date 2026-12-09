import { NextRequest, NextResponse } from "next/server";
import { scanLocalSeniorArchiveFolders } from "@/lib/archive-scanner";
import { getDb, resolveMaterialDiskPath } from "@/lib/db";
import { getGeminiConfig, runAutoIngest } from "@/lib/gemini";
import { parseGeminiErrorInfo } from "@/lib/gemini-errors";
import { extractQuestionsAndSolutionsBatch } from "@/lib/question-extractor";
import fs from "node:fs";
import type { Course, Material, Topic } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    let body: {
      courseId?: number;
      maxAiFiles?: number;
      includeSenior?: boolean;
      runAi?: boolean;
    } = {};
    try {
      body = await req.json();
    } catch {
      // Optional body
    }

    const courseId = body.courseId ? Number(body.courseId) : null;
    const maxAiFiles = Math.max(0, Math.min(Number(body.maxAiFiles ?? 4), 10));
    const includeSenior = body.includeSenior !== false;
    const runAi = body.runAi !== false;

    // 1. Always run safe, idempotent local folder scanner first (never alters current_batch data)
    const folderReport = scanLocalSeniorArchiveFolders();

    const geminiConfigured = Boolean(getGeminiConfig().apiKey);
    const analyzedDetails: Array<{
      materialId: number;
      courseCode: string;
      title: string;
      sourceScope: string;
      pairedSolutionTitle?: string | null;
      matchedTopics: string[];
      questionsAdded: number;
      solutionsPaired: number;
      formulasAdded: number;
      status: "analyzed" | "skipped" | "error";
      note?: string;
    }> = [];

    let aiFilesAnalyzed = 0;
    let questionsPropagated = 0;
    let solutionsPaired = 0;
    let figuresRendered = 0;
    let tablesExtracted = 0;
    let formulasPropagated = 0;
    let modelUsed: string | undefined;
    let fallbackUsed = false;
    let isHighDemand = false;

    if (runAi && geminiConfigured && maxAiFiles > 0) {
      // 2. Prioritize TF / CT / Quiz / Solution PDFs through our dedicated sequential Question & Solution extractor
      const qaReport = await extractQuestionsAndSolutionsBatch({
        courseId,
        maxFiles: Math.min(maxAiFiles, 2),
        includeSenior,
        forceReextract: false,
        delayBetweenFilesMs: 1400,
      });

      aiFilesAnalyzed += qaReport.filesProcessed;
      questionsPropagated += qaReport.questionsAdded;
      solutionsPaired += qaReport.solutionsPaired;
      figuresRendered += qaReport.figuresRendered;
      tablesExtracted += qaReport.tablesExtracted;
      formulasPropagated += qaReport.formulasAdded;
      modelUsed = qaReport.modelUsed || modelUsed;
      if (qaReport.fallbackUsed) fallbackUsed = true;
      if (qaReport.isHighDemand) isHighDemand = true;
      analyzedDetails.push(...qaReport.details);

      const remainingSlots = Math.max(0, maxAiFiles - qaReport.filesProcessed);

      // 3. Use any remaining AI slots to index unindexed slides / handwritten notes / outlines
      if (remainingSlots > 0 && !qaReport.details.some((d) => d.status === "error")) {
        const whereParts = [
          "m.ai_summary IS NULL",
          "m.file_size > 0",
          "m.file_size <= 10485760",
          "(m.mime_type = 'application/pdf' OR m.mime_type LIKE 'image/%')",
        ];
        const params: Array<string | number> = [];

        if (courseId) {
          whereParts.push("m.course_id = ?");
          params.push(courseId);
        }
        if (!includeSenior) {
          whereParts.push("COALESCE(m.source_scope, 'current_batch') = 'current_batch'");
        }

        const candidates = db
          .prepare(
            `SELECT m.*, c.code AS course_code
             FROM materials m
             JOIN courses c ON c.id = m.course_id
             WHERE ${whereParts.join(" AND ")}
             ORDER BY
               CASE WHEN COALESCE(m.source_scope, 'current_batch') = 'current_batch' THEN 0 ELSE 1 END,
               CASE m.archive_category
                 WHEN 'slides' THEN 0
                 WHEN 'notes' THEN 1
                 ELSE 2
               END,
               m.id DESC
             LIMIT ?`
          )
          .all(...params, remainingSlots) as unknown as Array<Material & { course_code: string }>;

        const insertFormula = db.prepare(`
          INSERT INTO topic_formulas (course_id, topic_id, title, formula_latex, conditions_or_notes, source_material_id)
          VALUES (?, ?, ?, ?, ?, ?)
        `);

        for (const mat of candidates) {
          const diskPath = resolveMaterialDiskPath(mat.file_path, mat.is_workspace_link);
          if (!diskPath || !fs.existsSync(diskPath)) {
            analyzedDetails.push({
              materialId: mat.id,
              courseCode: mat.course_code,
              title: mat.title,
              sourceScope: mat.source_scope || "current_batch",
              matchedTopics: [],
              questionsAdded: 0,
              solutionsPaired: 0,
              formulasAdded: 0,
              status: "skipped",
              note: "File missing on disk",
            });
            continue;
          }

          const course = db
            .prepare("SELECT * FROM courses WHERE id = ?")
            .get(mat.course_id) as unknown as Course;
          const courseTopics = db
            .prepare("SELECT * FROM topics WHERE course_id = ? ORDER BY sort_order ASC")
            .all(mat.course_id) as unknown as Topic[];

          try {
            const ingest = await runAutoIngest(course, courseTopics, mat);
            const primaryTopicId = mat.topic_id || ingest.matched_topic_ids?.[0] || null;

            db.prepare(
              `UPDATE materials
               SET ai_summary = ?,
                   ai_tags_json = ?,
                   topic_id = COALESCE(topic_id, ?),
                   lecture_number = COALESCE(lecture_number, ?),
                   version_tag = COALESCE(version_tag, ?)
               WHERE id = ?`
            ).run(
              ingest.summary || "",
              JSON.stringify(ingest.key_concepts || []),
              primaryTopicId,
              ingest.suggested_lecture_number || null,
              ingest.suggested_version_tag || null,
              mat.id
            );

            let fAdded = 0;
            if (primaryTopicId && Array.isArray(ingest.key_concepts)) {
              const existingFormulas = new Set(
                (
                  db
                    .prepare("SELECT LOWER(title) AS t FROM topic_formulas WHERE topic_id = ?")
                    .all(primaryTopicId) as Array<{ t: string }>
                ).map((r) => r.t)
              );

              for (const concept of ingest.key_concepts.slice(0, 6)) {
                const clean = String(concept || "").trim();
                if (!/[=ΘΩ≤≥∑√^ηωαβτσΔπ]|O\(|T\(|\bformula\b|\btheorem\b/i.test(clean)) continue;
                const parts = clean.split(/:\s*/);
                const fTitle = (parts.length > 1 ? parts[0] : clean.slice(0, 48)).trim();
                const fExpr = (parts.length > 1 ? parts.slice(1).join(": ") : clean).trim();
                if (!fTitle || existingFormulas.has(fTitle.toLowerCase())) continue;

                insertFormula.run(
                  mat.course_id,
                  primaryTopicId,
                  fTitle,
                  fExpr,
                  `Auto-extracted from ${mat.title}${
                    mat.source_scope === "senior_archive" ? " [Senior Archive]" : ""
                  }`,
                  mat.id
                );
                existingFormulas.add(fTitle.toLowerCase());
                fAdded++;
                formulasPropagated++;
              }
            }

            aiFilesAnalyzed++;
            analyzedDetails.push({
              materialId: mat.id,
              courseCode: mat.course_code,
              title: mat.title,
              sourceScope: mat.source_scope || "current_batch",
              matchedTopics: ingest.matched_topic_names || [],
              questionsAdded: 0,
              solutionsPaired: 0,
              formulasAdded: fAdded,
              status: "analyzed",
            });
          } catch (err) {
            const parsed = parseGeminiErrorInfo(err);
            analyzedDetails.push({
              materialId: mat.id,
              courseCode: mat.course_code,
              title: mat.title,
              sourceScope: mat.source_scope || "current_batch",
              matchedTopics: [],
              questionsAdded: 0,
              solutionsPaired: 0,
              formulasAdded: 0,
              status: "error",
              note: parsed.userMessage,
            });
            if (parsed.isTransient) break;
          }
        }
      }
    }

    const remainingRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM materials
         WHERE (ai_summary IS NULL OR (archive_category IN ('tf_questions', 'ct_questions', 'quiz') AND ai_summary NOT LIKE '[Q&A Extracted]%'))
           AND file_size > 0 AND file_size <= 48000000
           AND (mime_type = 'application/pdf' OR mime_type LIKE 'image/%')
           ${courseId ? "AND course_id = ?" : ""}`
      )
      .get(...(courseId ? [courseId] : [])) as { cnt: number };

    const remainingUnindexed = remainingRow?.cnt || 0;
    const modelNote = modelUsed ? ` via ${modelUsed}${fallbackUsed ? " (fallback)" : ""}` : "";
    const summaryText = `Scanned ${folderReport.coursesScanned} folders (+${folderReport.totalAdded} new files, ${folderReport.totalSeniorArchiveFiles} total [Senior Archive]). AI analyzed ${aiFilesAnalyzed} file${aiFilesAnalyzed === 1 ? "" : "s"}${modelNote} → +${questionsPropagated} topic-indexed Qs, ${solutionsPaired} solutions${
      figuresRendered > 0 ? `, ${figuresRendered} figures` : ""
    }${tablesExtracted > 0 ? `, ${tablesExtracted} tables` : ""} & +${formulasPropagated} formulas (${remainingUnindexed} PDF/images remaining). Current-batch data untouched.`;

    return NextResponse.json({
      ok: true,
      summary: summaryText,
      model_used: modelUsed,
      fallback_used: fallbackUsed,
      isHighDemand,
      report: {
        coursesScanned: folderReport.coursesScanned,
        newFilesDiscovered: folderReport.totalAdded,
        skippedDuplicates: folderReport.totalSkippedDuplicates,
        totalSeniorArchiveFiles: folderReport.totalSeniorArchiveFiles,
        aiFilesAnalyzed,
        questionsPropagated,
        solutionsPaired,
        figuresRendered,
        tablesExtracted,
        formulasPropagated,
        remainingUnindexed,
        geminiConfigured,
      },
      details: analyzedDetails.map((d) => ({
        ...d,
        error: d.note,
      })),
    });
  } catch (err) {
    console.error("POST /api/resources/scan-all error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Scan All Resources failed" },
      { status: 500 }
    );
  }
}
