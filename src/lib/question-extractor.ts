import fs from "node:fs";
import { getDb, resolveMaterialDiskPath } from "./db";
import { getGeminiConfig, runExtractQuestionsAndSolutions } from "./gemini";
import { parseGeminiErrorInfo } from "./gemini-errors";
import {
  buildPdfPageChunks,
  getPdfPageCount,
  renderPdfFigureToUpload,
  slicePdfPageRange,
  type PdfPageChunk,
} from "./pdf-figure-renderer";
import type { Course, Material, QuestionEvalType, Topic } from "./types";

export interface FileExtractionDetail {
  materialId: number;
  courseCode: string;
  title: string;
  sourceScope: string;
  pairedSolutionTitle?: string | null;
  chunkLabel?: string | null;
  matchedTopics: string[];
  questionsAdded: number;
  solutionsPaired: number;
  figuresRendered: number;
  tablesExtracted: number;
  formulasAdded: number;
  modelUsed?: string;
  usedFallback?: boolean;
  fallbackUsed?: boolean;
  isHighDemand?: boolean;
  status: "analyzed" | "skipped" | "error";
  note?: string;
}

export interface QuestionExtractionReport {
  filesProcessed: number;
  questionsAdded: number;
  solutionsPaired: number;
  figuresRendered: number;
  tablesExtracted: number;
  formulasAdded: number;
  remainingQuestionFiles: number;
  modelUsed?: string;
  usedFallback?: boolean;
  fallbackUsed?: boolean;
  isHighDemand?: boolean;
  details: FileExtractionDetail[];
}

export interface QueuedQuestionMaterial {
  id: number;
  course_id: number;
  course_code: string;
  title: string;
  kind: Material["kind"];
  archive_category: Material["archive_category"];
  source_scope: string;
  file_size: number;
  pageCount: number | null;
  chunks: PdfPageChunk[];
  model_used?: string;
  used_fallback?: number;
  pairedSolutionTitle: string | null;
}

const ELIGIBLE_MATERIALS_SQL = `(
  m.archive_category IN ('tf_questions', 'ct_questions', 'quiz')
  OR m.kind IN ('question_paper', 'solution')
  OR LOWER(m.title) LIKE '%solution%'
  OR LOWER(m.title) LIKE '%solve%'
  OR LOWER(m.title) LIKE '%tf%'
  OR LOWER(m.title) LIKE '%question%'
  OR LOWER(m.title) LIKE '%qb%'
)`;

export function isQuestionOrSolutionMaterial(
  mat: Pick<Material, "kind" | "archive_category" | "title" | "file_path">
): boolean {
  if (
    mat.archive_category === "tf_questions" ||
    mat.archive_category === "ct_questions" ||
    mat.archive_category === "quiz" ||
    mat.kind === "question_paper" ||
    mat.kind === "solution"
  ) {
    return true;
  }
  return /\b(tf|term\s*final|ct\s*\d*|class\s*test|quiz|qb|question\s*bank|solution|solve|soln)\b/i.test(
    `${mat.title} ${mat.file_path}`
  );
}

export function isSolutionMaterial(mat: Pick<Material, "kind" | "title" | "file_path">): boolean {
  if (mat.kind === "solution") return true;
  return /\b(solution|solutions|solve|solved|soln)\b/i.test(`${mat.title} ${mat.file_path}`);
}

export function inferEvalType(course: Course, mat: Material): QuestionEvalType {
  if (course.type === "sessional") return "lab_quiz";
  if (
    mat.archive_category === "ct_questions" ||
    /\bct\s*\d|\bclass\s*test\b/i.test(`${mat.title} ${mat.file_path}`)
  ) {
    return "ct";
  }
  return "term_final";
}

export function extractSessionTokens(text: string): string[] {
  const tokens = new Set<string>();
  const spanRe = /\b(\d{2})\s*[-–]\s*(\d{2})\b/g;
  let m: RegExpExecArray | null;
  while ((m = spanRe.exec(text)) !== null) {
    tokens.add(`${m[1]}-${m[2]}`);
    const endYr = 2000 + Number(m[2]);
    if (endYr >= 2000 && endYr <= 2035) tokens.add(String(endYr));
  }
  const yrRe = /\b(20[0-3]\d)\b/g;
  while ((m = yrRe.exec(text)) !== null) {
    tokens.add(m[1]);
  }
  if (/\bqb\b|question\s*bank/i.test(text)) {
    tokens.add("qb");
  }
  return Array.from(tokens);
}

export function inferYearFromText(text: string): number {
  const span = /\b(\d{2})\s*[-–]\s*(\d{2})\b/.exec(text);
  if (span) {
    const endYr = 2000 + Number(span[2]);
    if (endYr >= 2000 && endYr <= 2035) return endYr;
  }
  const fullYear = /\b(20[0-3]\d)\b/.exec(text);
  if (fullYear) return Number(fullYear[1]);
  return new Date().getFullYear();
}

function inferTermLabel(yearOrSession: string, year: number): string {
  const clean = (yearOrSession || "").trim();
  if (/^\d{4}\s*[-–]\s*\d{2,4}$/.test(clean)) return clean.replace(/\s+/g, "");
  const shortSpan = /^(\d{2})\s*[-–]\s*(\d{2})$/.exec(clean);
  if (shortSpan) return `20${shortSpan[1]}-${shortSpan[2]}`;
  return `${year - 1}-${String(year).slice(-2)}`;
}

function normalizeQuestionPart(part: string): string {
  return part
    .toLowerCase()
    .replace(/^question\s*/i, "q")
    .replace(/\s+/g, "")
    .replace(/[^a-z0-9()]/g, "");
}

function normalizeStatementKey(stmt: string): string {
  return stmt
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .slice(0, 72);
}

/**
 * Mandatory topic mapping: ALWAYS returns a valid syllabus topic_id from `topics`
 * (never leaves questions unmapped when the course has syllabus topics).
 */
export function matchMandatoryTopicId(
  topics: Topic[],
  geminiTopicId: number | null,
  topicHint: string,
  questionText: string,
  extraContext = "",
  fallbackTopicId: number | null = null
): number | null {
  if (topics.length === 0) return null;
  if (geminiTopicId && topics.some((t) => t.id === geminiTopicId)) {
    return geminiTopicId;
  }

  const hay = `${topicHint} ${questionText} ${extraContext}`.toLowerCase();
  const stop = new Set([
    "the", "and", "for", "with", "from", "into", "that", "this", "what", "find",
    "calculate", "derive", "explain", "define", "show", "using", "given", "basic",
    "introduction", "system", "problem", "following", "determine", "write", "briefly",
  ]);

  let bestId: number | null = null;
  let bestScore = 0;

  for (const t of topics) {
    const words = `${t.title} ${t.module_group} ${t.description}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !stop.has(w));
    const unique = new Set(words);
    let score = 0;
    for (const w of unique) {
      if (hay.includes(w)) {
        score += t.title.toLowerCase().includes(w) ? 3 : 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestId = t.id;
    }
  }

  if (bestId && bestScore >= 1) return bestId;
  if (fallbackTopicId && topics.some((t) => t.id === fallbackTopicId)) return fallbackTopicId;
  return topics[0].id;
}

function findPairedSolutionFile(
  questionMat: Material,
  courseMaterials: Material[]
): Material | null {
  if (isSolutionMaterial(questionMat)) return null;

  const qTokens = extractSessionTokens(`${questionMat.title} ${questionMat.file_path}`);
  if (qTokens.length === 0) return null;

  const solutionCandidates = courseMaterials.filter(
    (m) =>
      m.id !== questionMat.id &&
      isSolutionMaterial(m) &&
      m.file_size > 0 &&
      m.file_size <= 9.5 * 1024 * 1024 &&
      (m.mime_type === "application/pdf" || m.mime_type.startsWith("image/"))
  );

  let best: Material | null = null;
  let bestOverlap = 0;

  for (const sol of solutionCandidates) {
    const sTokens = extractSessionTokens(`${sol.title} ${sol.file_path}`);
    const overlap = qTokens.filter((t) => sTokens.includes(t)).length;
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
      best = sol;
    }
  }

  return bestOverlap > 0 ? best : null;
}

function sortCandidateQuestionMaterials<T extends Material & { course_code: string }>(
  rawCandidates: T[]
): T[] {
  return [...rawCandidates].sort((a, b) => {
    const aScope = (a.source_scope || "current_batch") === "current_batch" ? 0 : 1;
    const bScope = (b.source_scope || "current_batch") === "current_batch" ? 0 : 1;
    if (aScope !== bScope) return aScope - bScope;

    const aLarge = a.file_size > 9.5 * 1024 * 1024 ? 1 : 0;
    const bLarge = b.file_size > 9.5 * 1024 * 1024 ? 1 : 0;
    if (aLarge !== bLarge) return aLarge - bLarge;

    const aYear = inferYearFromText(`${a.title} ${a.file_path}`);
    const bYear = inferYearFromText(`${b.title} ${b.file_path}`);
    if (aYear !== bYear) return bYear - aYear;

    const aSol = isSolutionMaterial(a) ? 1 : 0;
    const bSol = isSolutionMaterial(b) ? 1 : 0;
    if (aSol !== bSol) return aSol - bSol;

    return a.file_size - b.file_size;
  });
}

function buildQueuedMaterialInfo(
  m: Material & { course_code: string },
  courseMaterials: Material[]
): QueuedQuestionMaterial {
  const diskPath = resolveMaterialDiskPath(m.file_path, m.is_workspace_link);
  const pageCount =
    m.mime_type === "application/pdf" && diskPath ? getPdfPageCount(diskPath) : 1;
  const chunks =
    m.mime_type === "application/pdf"
      ? buildPdfPageChunks(pageCount, m.file_size, 5)
      : [{ chunkIndex: 1, totalChunks: 1, startPage: 1, endPage: 1, totalPages: 1 }];
  const paired = findPairedSolutionFile(m, courseMaterials);

  return {
    id: m.id,
    course_id: m.course_id,
    course_code: m.course_code,
    title: m.title,
    kind: m.kind,
    archive_category: m.archive_category ?? null,
    source_scope: m.source_scope || "current_batch",
    file_size: m.file_size,
    pageCount,
    chunks,
    model_used: m.model_used || "",
    used_fallback: m.used_fallback || 0,
    pairedSolutionTitle: paired ? paired.title : null,
  };
}

/**
 * Returns the ordered queue of unextracted eligible PDFs/images (or a specific materialId),
 * complete with exact PDF page counts & sequential page-range chunks for large/merged PDFs!
 */
export function getUnextractedQuestionMaterials(options: {
  courseId?: number | null;
  materialId?: number | null;
  includeSenior?: boolean;
  limit?: number;
}): QueuedQuestionMaterial[] {
  const db = getDb();
  const whereParts = [
    "m.file_size > 0",
    "m.file_size <= 80000000", // Chunking supports huge merged PDFs cleanly!
    "(m.mime_type = 'application/pdf' OR m.mime_type LIKE 'image/%')",
  ];
  const params: Array<string | number> = [];

  if (options.materialId) {
    whereParts.push("m.id = ?");
    params.push(Number(options.materialId));
  } else {
    whereParts.push(ELIGIBLE_MATERIALS_SQL);
    whereParts.push("(m.ai_summary IS NULL OR m.ai_summary NOT LIKE '[Q&A Extracted]%')");
    if (options.courseId) {
      whereParts.push("m.course_id = ?");
      params.push(Number(options.courseId));
    }
    if (options.includeSenior === false) {
      whereParts.push("COALESCE(m.source_scope, 'current_batch') = 'current_batch'");
    }
  }

  const raw = db
    .prepare(
      `SELECT m.*, c.code AS course_code
       FROM materials m
       JOIN courses c ON c.id = m.course_id
       WHERE ${whereParts.join(" AND ")}`
    )
    .all(...params) as unknown as Array<Material & { course_code: string }>;

  const sorted = options.materialId
    ? raw
    : sortCandidateQuestionMaterials(raw).slice(0, options.limit ?? 20);

  const materialsByCourse = new Map<number, Material[]>();
  return sorted.map((m) => {
    if (!materialsByCourse.has(m.course_id)) {
      const cMats = db
        .prepare("SELECT * FROM materials WHERE course_id = ?")
        .all(m.course_id) as unknown as Material[];
      materialsByCourse.set(m.course_id, cMats);
    }
    return buildQueuedMaterialInfo(m, materialsByCourse.get(m.course_id)!);
  });
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function extractQuestionsAndSolutionsBatch(options: {
  courseId?: number | null;
  materialId?: number | null;
  maxFiles?: number;
  includeSenior?: boolean;
  forceReextract?: boolean;
  strictPrimary?: boolean;
  startPage?: number | null;
  endPage?: number | null;
  isFinalChunk?: boolean;
  delayBetweenFilesMs?: number;
}): Promise<QuestionExtractionReport> {
  const db = getDb();
  const geminiConfigured = Boolean(getGeminiConfig().apiKey);
  const courseId = options.courseId ? Number(options.courseId) : null;
  const materialId = options.materialId ? Number(options.materialId) : null;
  const maxFiles = Math.max(0, Math.min(Number(options.maxFiles ?? 1), 10));
  const includeSenior = options.includeSenior !== false;
  const forceReextract = Boolean(options.forceReextract);
  const strictPrimary = Boolean(options.strictPrimary);
  const delayBetweenFilesMs = Math.max(0, Number(options.delayBetweenFilesMs ?? 1200));

  const details: FileExtractionDetail[] = [];
  let filesProcessed = 0;
  let questionsAdded = 0;
  let solutionsPaired = 0;
  let figuresRendered = 0;
  let tablesExtracted = 0;
  let formulasAdded = 0;
  let lastModelUsed: string | undefined;
  let anyFallbackUsed = false;
  let anyHighDemand = false;

  if (geminiConfigured && maxFiles > 0) {
    const whereParts: string[] = [
      "m.file_size > 0",
      "m.file_size <= 80000000",
      "(m.mime_type = 'application/pdf' OR m.mime_type LIKE 'image/%')",
    ];
    const params: Array<string | number> = [];

    if (materialId) {
      whereParts.push("m.id = ?");
      params.push(materialId);
    } else {
      whereParts.push(ELIGIBLE_MATERIALS_SQL);
      if (!forceReextract) {
        whereParts.push("(m.ai_summary IS NULL OR m.ai_summary NOT LIKE '[Q&A Extracted]%')");
      }
      if (courseId) {
        whereParts.push("m.course_id = ?");
        params.push(courseId);
      }
      if (!includeSenior) {
        whereParts.push("COALESCE(m.source_scope, 'current_batch') = 'current_batch'");
      }
    }

    const rawCandidates = db
      .prepare(
        `SELECT m.*, c.code AS course_code
         FROM materials m
         JOIN courses c ON c.id = m.course_id
         WHERE ${whereParts.join(" AND ")}`
      )
      .all(...params) as unknown as Array<Material & { course_code: string }>;

    const batch = sortCandidateQuestionMaterials(rawCandidates).slice(0, maxFiles);

    const insertQuestion = db.prepare(`
      INSERT INTO questions (
        course_id, topic_id, eval_type, year, term_label, source_course_code,
        section_set, question_part, marks, statement, difficulty,
        status, solve_count, solution_notes, step_by_step_solution_md,
        material_id, source_scope, source_label,
        page_number, tables_md, figure_description, figure_diagram, figure_images_json,
        model_used, used_fallback
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unsolved', 0, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const enrichExistingSeniorQuestion = db.prepare(`
      UPDATE questions
      SET step_by_step_solution_md = CASE WHEN (? = 1 OR LENGTH(TRIM(COALESCE(step_by_step_solution_md, ''))) < 20) AND LENGTH(?) > 20 THEN ? ELSE step_by_step_solution_md END,
          topic_id = COALESCE(topic_id, ?),
          page_number = COALESCE(page_number, ?),
          tables_md = CASE WHEN (? = 1 OR LENGTH(TRIM(COALESCE(tables_md, ''))) = 0) AND LENGTH(?) > 0 THEN ? ELSE tables_md END,
          figure_description = CASE WHEN (? = 1 OR LENGTH(TRIM(COALESCE(figure_description, ''))) = 0) AND LENGTH(?) > 0 THEN ? ELSE figure_description END,
          figure_diagram = CASE WHEN (? = 1 OR LENGTH(TRIM(COALESCE(figure_diagram, ''))) = 0) AND LENGTH(?) > 0 THEN ? ELSE figure_diagram END,
          figure_images_json = CASE WHEN (? = 1 OR COALESCE(figure_images_json, '[]') = '[]') AND ? != '[]' THEN ? ELSE figure_images_json END,
          model_used = CASE WHEN ? = 1 OR LENGTH(COALESCE(model_used, '')) = 0 THEN ? ELSE model_used END,
          used_fallback = CASE WHEN ? = 1 THEN ? ELSE used_fallback END
      WHERE id = ?
    `);

    const insertFormula = db.prepare(`
      INSERT INTO topic_formulas (course_id, topic_id, title, formula_latex, conditions_or_notes, source_material_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    for (let idx = 0; idx < batch.length; idx++) {
      if (idx > 0 && delayBetweenFilesMs > 0) {
        await sleep(delayBetweenFilesMs);
      }

      const mat = batch[idx];
      const diskPath = resolveMaterialDiskPath(mat.file_path, mat.is_workspace_link);
      if (!diskPath || !fs.existsSync(diskPath)) {
        details.push({
          materialId: mat.id,
          courseCode: mat.course_code,
          title: mat.title,
          sourceScope: mat.source_scope || "current_batch",
          matchedTopics: [],
          questionsAdded: 0,
          solutionsPaired: 0,
          figuresRendered: 0,
          tablesExtracted: 0,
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
        .prepare("SELECT * FROM topics WHERE course_id = ? ORDER BY sort_order ASC, id ASC")
        .all(mat.course_id) as unknown as Topic[];
      const courseMaterials = db
        .prepare("SELECT * FROM materials WHERE course_id = ?")
        .all(mat.course_id) as unknown as Material[];

      const pairedSol = findPairedSolutionFile(mat, courseMaterials);

      // Determine page-range chunks for this file
      const isPdf = mat.mime_type === "application/pdf";
      const totalPages = isPdf ? getPdfPageCount(diskPath) : 1;

      let chunksToRun: Array<{ startPage: number; endPage: number; isFinal: boolean }> = [];
      if (options.startPage && options.endPage && isPdf && totalPages) {
        const sp = Math.max(1, Math.min(totalPages, Number(options.startPage)));
        const ep = Math.max(sp, Math.min(totalPages, Number(options.endPage)));
        chunksToRun = [
          {
            startPage: sp,
            endPage: ep,
            isFinal: options.isFinalChunk ?? ep >= totalPages,
          },
        ];
      } else if (isPdf && totalPages && totalPages > 6) {
        // Automatic multi-chunk sequential processing for large/merged PDFs (e.g., 8-year banks)
        const autoChunks = buildPdfPageChunks(totalPages, mat.file_size, 5);
        chunksToRun = autoChunks.map((c, ci) => ({
          startPage: c.startPage,
          endPage: c.endPage,
          isFinal: ci === autoChunks.length - 1,
        }));
      } else {
        chunksToRun = [{ startPage: 1, endPage: totalPages || 1, isFinal: true }];
      }

      for (let cIdx = 0; cIdx < chunksToRun.length; cIdx++) {
        if (cIdx > 0 && delayBetweenFilesMs > 0) {
          await sleep(delayBetweenFilesMs);
        }

        const chunk = chunksToRun[cIdx];
        const useSlice =
          isPdf &&
          totalPages !== null &&
          (chunk.startPage > 1 || chunk.endPage < totalPages);
        const chunkLabel =
          totalPages && totalPages > 1 && (useSlice || chunksToRun.length > 1)
            ? `Pages ${chunk.startPage}–${chunk.endPage} of ${totalPages}`
            : null;

        let sliced: { tempPath: string; fileSize: number; cleanup: () => void } | null = null;
        if (useSlice) {
          sliced = slicePdfPageRange(diskPath, chunk.startPage, chunk.endPage);
        }

        try {
          const extracted = await runExtractQuestionsAndSolutions(
            course,
            courseTopics,
            mat,
            // Only attach paired solution on single-chunk or first few chunks to keep token footprint crisp
            pairedSol,
            {
              chunkRange:
                sliced && totalPages
                  ? {
                      startPage: chunk.startPage,
                      endPage: chunk.endPage,
                      totalPages,
                      chunkDiskPath: sliced.tempPath,
                    }
                  : null,
              strictPrimary,
            }
          );

          const usedModel = extracted.model_used || getGeminiConfig().model;
          const usedFallback = Boolean(extracted.fallback_used);
          lastModelUsed = usedModel;
          if (usedFallback) anyFallbackUsed = true;

          const primaryTopicId =
            mat.topic_id ||
            extracted.matched_topic_ids.find((tid) => courseTopics.some((t) => t.id === tid)) ||
            (courseTopics[0]?.id ?? null);

          // Stamp [Q&A Extracted] only when final chunk completes (keeps partial chunk runs resumable!)
          if (chunk.isFinal) {
            const taggedSummary = `[Q&A Extracted] ${extracted.summary || mat.title}`;
            db.prepare(
              `UPDATE materials
               SET ai_summary = ?,
                   ai_tags_json = ?,
                   topic_id = COALESCE(topic_id, ?),
                   model_used = ?,
                   used_fallback = ?
               WHERE id = ?`
            ).run(
              taggedSummary,
              JSON.stringify(extracted.key_concepts || []),
              primaryTopicId,
              usedModel,
              usedFallback ? 1 : 0,
              mat.id
            );
          } else {
            db.prepare(
              `UPDATE materials
               SET topic_id = COALESCE(topic_id, ?),
                   model_used = ?,
                   used_fallback = ?
               WHERE id = ?`
            ).run(primaryTopicId, usedModel, usedFallback ? 1 : 0, mat.id);
          }

          const existingRows = db
            .prepare(
              `SELECT id, year, section_set, question_part, statement, step_by_step_solution_md, source_scope, used_fallback
               FROM questions
               WHERE course_id = ?`
            )
            .all(mat.course_id) as Array<{
            id: number;
            year: number;
            section_set: string;
            question_part: string;
            statement: string;
            step_by_step_solution_md: string;
            source_scope: string;
            used_fallback: number;
          }>;

          const existingByYearPart = new Map<
            string,
            { id: number; hasSol: boolean; sourceScope: string; wasFallback: boolean }
          >();
          const existingByStmt = new Map<
            string,
            { id: number; hasSol: boolean; sourceScope: string; wasFallback: boolean }
          >();

          for (const r of existingRows) {
            const ypKey = `${r.year}|${normalizeQuestionPart(r.question_part)}`;
            const stKey = `${r.year}|${normalizeStatementKey(r.statement)}`;
            const meta = {
              id: r.id,
              hasSol: Boolean(
                r.step_by_step_solution_md && r.step_by_step_solution_md.trim().length > 20
              ),
              sourceScope: r.source_scope || "current_batch",
              wasFallback: Boolean(r.used_fallback),
            };
            if (!existingByYearPart.has(ypKey)) existingByYearPart.set(ypKey, meta);
            if (stKey.length > 10 && !existingByStmt.has(stKey)) existingByStmt.set(stKey, meta);
          }

          const evalType = inferEvalType(course, mat);
          const fallbackYear = inferYearFromText(`${mat.title} ${mat.file_path}`);
          const sourceScope =
            mat.source_scope === "senior_archive" ? "senior_archive" : "current_batch";
          const sourceLabel =
            mat.title ||
            mat.source_label ||
            (sourceScope === "senior_archive" ? "Senior Archive" : "Current Batch");

          let qAdded = 0;
          let sPaired = 0;
          let figsRendered = 0;
          let tblsExtracted = 0;

          for (let qIdx = 0; qIdx < Math.min(extracted.questions.length, 40); qIdx++) {
            const q = extracted.questions[qIdx];
            const stmt = q.question_text.trim();
            if (!stmt || stmt.length < 8) continue;

            const yr =
              q.year && q.year >= 2000 && q.year <= 2035
                ? q.year
                : inferYearFromText(`${q.year_or_session} ${mat.title} ${mat.file_path}`) ||
                  fallbackYear;
            const part = (q.question_number || "Q1(a)").trim();
            const normPart = normalizeQuestionPart(part);
            const ypKey = `${yr}|${normPart}`;
            const stKey = `${yr}|${normalizeStatementKey(stmt)}`;
            const termLabel = inferTermLabel(q.year_or_session, yr);

            const topicId = matchMandatoryTopicId(
              courseTopics,
              q.matched_topic_id,
              q.topic_hint,
              stmt,
              `${q.figure_description || ""} ${q.tables_markdown || ""}`,
              primaryTopicId
            );

            const tablesMd = (q.tables_markdown || "").trim();
            const figDesc = (q.figure_description || "").trim();
            const figDiag = (q.figure_diagram || "").trim();
            const pageNum = q.page_number && q.page_number >= 1 ? q.page_number : null;

            const figureImages: string[] = [];
            if (q.has_figure && pageNum && isPdf && fs.existsSync(diskPath)) {
              const url = renderPdfFigureToUpload({
                pdfDiskPath: diskPath,
                materialId: mat.id,
                pageNumber: pageNum,
                figureTag: `${normPart || `q${qIdx + 1}`}`,
                bbox: q.figure_bbox,
              });
              if (url) {
                figureImages.push(url);
                figsRendered++;
                figuresRendered++;
              }
            }

            if (tablesMd.length > 0) {
              tblsExtracted++;
              tablesExtracted++;
            }

            const figImagesJson = JSON.stringify(figureImages);

            const cleanSolution = q.solution_text?.trim()
              ? pairedSol
                ? `${q.solution_text.trim()}\n\n*Source: Paired with ${pairedSol.title} [${
                    sourceScope === "senior_archive" ? "Senior Archive" : "Current Batch"
                  }]*`
                : isSolutionMaterial(mat)
                ? `${q.solution_text.trim()}\n\n*Source: Extracted from ${mat.title} [${
                    sourceScope === "senior_archive" ? "Senior Archive" : "Current Batch"
                  }]*`
                : q.solution_text.trim()
              : "";

            const matchByStmt = existingByStmt.get(stKey);
            const matchByPart = isSolutionMaterial(mat) ? existingByYearPart.get(ypKey) : undefined;
            const existingMatch = matchByStmt || matchByPart;

            if (existingMatch) {
              const canEnrich = !(
                sourceScope === "senior_archive" && existingMatch.sourceScope === "current_batch"
              );
              if (canEnrich) {
                // Upgrade fallback-generated item when re-extracted on primary model!
                const upgradeFromFallback =
                  !usedFallback && (existingMatch.wasFallback || strictPrimary || forceReextract)
                    ? 1
                    : 0;
                const willAddSol =
                  cleanSolution.length > 20 && (!existingMatch.hasSol || upgradeFromFallback === 1);
                enrichExistingSeniorQuestion.run(
                  upgradeFromFallback,
                  cleanSolution,
                  cleanSolution,
                  topicId,
                  pageNum,
                  upgradeFromFallback,
                  tablesMd,
                  tablesMd,
                  upgradeFromFallback,
                  figDesc,
                  figDesc,
                  upgradeFromFallback,
                  figDiag,
                  figDiag,
                  upgradeFromFallback,
                  figImagesJson,
                  figImagesJson,
                  upgradeFromFallback,
                  usedModel,
                  upgradeFromFallback,
                  usedFallback ? 1 : 0,
                  existingMatch.id
                );
                if (willAddSol) {
                  existingMatch.hasSol = true;
                  sPaired++;
                  solutionsPaired++;
                }
              }
              continue;
            }

            const info = insertQuestion.run(
              mat.course_id,
              topicId,
              evalType,
              yr,
              termLabel,
              q.course_code || course.code,
              q.section || (evalType === "term_final" ? "Section A" : evalType.toUpperCase()),
              part,
              Math.max(1, Math.min(Number(q.marks) || (evalType === "term_final" ? 10 : 5), 60)),
              stmt,
              q.difficulty,
              cleanSolution,
              mat.id,
              sourceScope,
              sourceLabel,
              pageNum,
              tablesMd,
              figDesc,
              figDiag,
              figImagesJson,
              usedModel,
              usedFallback ? 1 : 0
            );

            const newId = Number(info.lastInsertRowid);
            const entry = {
              id: newId,
              hasSol: cleanSolution.length > 20,
              sourceScope,
              wasFallback: usedFallback,
            };
            existingByYearPart.set(ypKey, entry);
            existingByStmt.set(stKey, entry);

            qAdded++;
            questionsAdded++;
            if (cleanSolution.length > 20) {
              sPaired++;
              solutionsPaired++;
            }
          }

          let fAdded = 0;
          if (primaryTopicId && Array.isArray(extracted.key_concepts)) {
            const existingFormulas = new Set(
              (
                db
                  .prepare("SELECT LOWER(title) AS t FROM topic_formulas WHERE topic_id = ?")
                  .all(primaryTopicId) as Array<{ t: string }>
              ).map((r) => r.t)
            );

            for (const concept of extracted.key_concepts.slice(0, 6)) {
              const clean = String(concept || "").trim();
              if (!/[=ΘΩ≤≥∑√^ηωαβτσΔπ]|O\(|T\(|\bformula\b|\btheorem\b|\blaw\b/i.test(clean)) {
                continue;
              }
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
                  sourceScope === "senior_archive" ? " [Senior Archive]" : ""
                }`,
                mat.id
              );
              existingFormulas.add(fTitle.toLowerCase());
              fAdded++;
              formulasAdded++;
            }
          }

          filesProcessed++;
          details.push({
            materialId: mat.id,
            courseCode: mat.course_code,
            title: mat.title,
            sourceScope,
            pairedSolutionTitle: pairedSol ? pairedSol.title : null,
            chunkLabel,
            matchedTopics: extracted.matched_topic_names || [],
            questionsAdded: qAdded,
            solutionsPaired: sPaired,
            figuresRendered: figsRendered,
            tablesExtracted: tblsExtracted,
            formulasAdded: fAdded,
            modelUsed: usedModel,
            usedFallback,
            fallbackUsed: usedFallback,
            status: "analyzed",
          });
        } catch (err) {
          const parsed = parseGeminiErrorInfo(err);
          if (parsed.isTransient || parsed.isHighDemand) {
            anyHighDemand = true;
          }
          details.push({
            materialId: mat.id,
            courseCode: mat.course_code,
            title: mat.title,
            sourceScope: mat.source_scope || "current_batch",
            pairedSolutionTitle: pairedSol ? pairedSol.title : null,
            chunkLabel,
            matchedTopics: [],
            questionsAdded: 0,
            solutionsPaired: 0,
            figuresRendered: 0,
            tablesExtracted: 0,
            formulasAdded: 0,
            isHighDemand: parsed.isHighDemand || parsed.isTransient,
            status: "error",
            note: parsed.userMessage,
          });
          if (parsed.isTransient) break;
        } finally {
          sliced?.cleanup();
        }
      }
      if (anyHighDemand) break;
    }
  }

  // Ensure any previously unmapped questions in this course get topic-indexed too
  if (courseId) {
    const courseTopics = db
      .prepare("SELECT * FROM topics WHERE course_id = ? ORDER BY sort_order ASC, id ASC")
      .all(courseId) as unknown as Topic[];
    if (courseTopics.length > 0) {
      const unmappedRows = db
        .prepare(
          "SELECT id, statement, figure_description FROM questions WHERE course_id = ? AND topic_id IS NULL"
        )
        .all(courseId) as Array<{ id: number; statement: string; figure_description: string }>;
      const fixTopicStmt = db.prepare("UPDATE questions SET topic_id = ? WHERE id = ?");
      for (const u of unmappedRows) {
        const tid = matchMandatoryTopicId(
          courseTopics,
          null,
          "",
          u.statement,
          u.figure_description || ""
        );
        if (tid) fixTopicStmt.run(tid, u.id);
      }
    }
  }

  const remainingRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM materials m
       WHERE ${ELIGIBLE_MATERIALS_SQL}
         AND (m.ai_summary IS NULL OR m.ai_summary NOT LIKE '[Q&A Extracted]%')
         AND m.file_size > 0 AND m.file_size <= 80000000
         AND (m.mime_type = 'application/pdf' OR m.mime_type LIKE 'image/%')
         ${courseId ? "AND m.course_id = ?" : ""}`
    )
    .get(...(courseId ? [courseId] : [])) as { cnt: number };

  return {
    filesProcessed,
    questionsAdded,
    solutionsPaired,
    figuresRendered,
    tablesExtracted,
    formulasAdded,
    remainingQuestionFiles: remainingRow?.cnt || 0,
    modelUsed: lastModelUsed,
    usedFallback: anyFallbackUsed,
    fallbackUsed: anyFallbackUsed,
    isHighDemand: anyHighDemand,
    details,
  };
}
