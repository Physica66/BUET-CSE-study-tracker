import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { getSetting, resolveMaterialDiskPath } from "./db";
import { parseGeminiErrorInfo } from "./gemini-errors";
import type {
  AiGapAnalysisResult,
  AiIngestResult,
  AiNoteCheckResult,
  AiVivaPrompt,
  AiYoutubeSuggestionsResult,
  AnimeNerdExpression,
  AnimePersona,
  ConfidenceLevel,
  Course,
  CourseTutorMessage,
  CourseTutorSession,
  DailyStudyPlanPayload,
  DayOfWeek,
  ExamHubType,
  FeynmanFeedback,
  HandwrittenGradeResult,
  Material,
  MistakeEntry,
  ModelTestAttemptFeedback,
  ModelTestPayload,
  ModelTestRecord,
  QuestionDoubtMessage,
  RoutineSlot,
  RoutineSlotType,
  SessionalItem,
  TermFinalQuestion,
  Topic,
  TopicAnalytics,
  TopicFormula,
  TopicYoutubeClass,
  TutorExpression,
} from "./types";

export const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";

const CLEAN_MATH_PROMPT_RULES = `Math & Presentation Formatting Rules (STRICT):
- Write clean, directly readable math using real Unicode symbols (Θ, Ω, Ο, ∑, ∏, √, ×, ·, ≤, ≥, ≠, ∈, ∞, →, ⇒, α, β, θ, λ, μ, π, Δ) and simple exponents/subscripts like n^2, 2^{k+1}, log_2 n, a_i, T(n/2).
- NEVER wrap expressions in LaTeX delimiters ($ or $$ or \\( \\) or \\[ \\]).
- NEVER emit raw LaTeX source commands such as \\frac, \\log, \\Theta, \\Omega, \\sum, \\text, \\mathrm, \\left, \\right, \\cdot, or \\times.
- NEVER emit broken repeated carets (^^) or stray unmatched asterisks (**).
- NEVER include roleplay/narrative stage directions like *adjusts glasses*, *pushes up glasses*, *smiles*, or *nods*—the animated UI avatar handles all expressions and gestures.`;

export interface GeminiModelOption {
  id: string;
  label: string;
  description: string;
}

export const CURATED_GEMINI_MODELS: GeminiModelOption[] = [
  {
    id: "gemini-4-hydrogen",
    label: "Gemini 4 Hydrogen",
    description: "Default — Fast, full-capability multimodal model for PDFs, figures, solutions & tutoring",
  },
  {
    id: "gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    description: "Non-lite multimodal fallback — strong vision/table extraction & Q-Bank parsing",
  },
  {
    id: "gemini-3.7-flash",
    label: "Gemini 3.7 Flash",
    description: "Non-lite multimodal fallback — reliable secondary capacity",
  },
  {
    id: "gemini-4-neon",
    label: "Gemini 4 Neon",
    description: "Frontier reasoning — best for tough proofs, derivations & gap analysis",
  },
  {
    id: "gemini-4-argon",
    label: "Gemini 4 Argon",
    description: "Extended multi-step reasoning",
  },
  {
    id: "gemini-4-carbon",
    label: "Gemini 4 Carbon",
    description: "Flagship deep reasoning",
  },
  {
    id: "gemini-3.5-flash-lite",
    label: "Gemini 3.5 Flash-Lite (Lightweight)",
    description: "Lightweight model — only used if you explicitly select it (may miss dense diagrams/questions)",
  },
];

export function isLiteGeminiModel(modelId: string | null | undefined): boolean {
  return /\blite\b/i.test(String(modelId || ""));
}

export function formatGeminiModelName(modelId: string): string {
  const match = CURATED_GEMINI_MODELS.find((m) => m.id === modelId);
  return match ? match.label : modelId;
}

export function getGeminiConfig(): {
  apiKey: string | null;
  model: string;
  fallbackModel: string;
} {
  const dbKey = getSetting("gemini_api_key");
  const apiKey = (dbKey && dbKey.trim()) || process.env.GEMINI_API_KEY || null;
  const storedModel = getSetting("gemini_model");
  const model =
    storedModel && storedModel !== "gemini-2.5-flash"
      ? storedModel
      : DEFAULT_GEMINI_MODEL;
  const storedFallback = (getSetting("gemini_fallback_model") || "auto").trim();
  const fallbackModel = storedFallback || "auto";
  return { apiKey, model, fallbackModel };
}

export async function listAccountGeminiModels(): Promise<GeminiModelOption[]> {
  const { ai } = getClient();
  const pager = await ai.models.list();
  const discovered: GeminiModelOption[] = [];

  for await (const m of pager) {
    const rawName = (m.name || "").replace(/^models\//, "");
    if (!rawName || !rawName.toLowerCase().includes("gemini")) continue;
    const actions = m.supportedActions || [];
    if (actions.length > 0 && !actions.includes("generateContent")) continue;

    discovered.push({
      id: rawName,
      label: m.displayName || rawName,
      description: m.description || "Available on your Gemini API account",
    });
  }

  return discovered;
}

function getClient(): { ai: GoogleGenAI; model: string } {
  const { apiKey, model } = getGeminiConfig();
  if (!apiKey) {
    throw new Error(
      "Gemini API key is not configured. Open Settings (top right) to add your Gemini API key."
    );
  }
  return { ai: new GoogleGenAI({ apiKey }), model };
}

export interface GeminiRunMeta {
  model_used: string;
  primary_model: string;
  fallback_used: boolean;
  retries: number;
}

let lastGeminiRunMeta: GeminiRunMeta = {
  model_used: DEFAULT_GEMINI_MODEL,
  primary_model: DEFAULT_GEMINI_MODEL,
  fallback_used: false,
  retries: 0,
};

export function getLastGeminiRunMeta(): GeminiRunMeta {
  return { ...lastGeminiRunMeta };
}

export class GeminiServiceError extends Error {
  httpStatus: number;
  code: string;
  retryable: boolean;
  isHighDemand: boolean;
  attemptedModels: string[];

  constructor(params: {
    message: string;
    httpStatus: number;
    code: string;
    retryable: boolean;
    isHighDemand: boolean;
    attemptedModels: string[];
  }) {
    super(params.message);
    this.name = "GeminiServiceError";
    this.httpStatus = params.httpStatus;
    this.code = params.code;
    this.retryable = params.retryable;
    this.isHighDemand = params.isHighDemand;
    this.attemptedModels = params.attemptedModels;
  }
}

/**
 * Returns non-lite capability fallback models ONLY by default.
 * Never silently falls back to a *-lite model unless the user explicitly selected one in Settings.
 */
export function getFallbackGeminiModels(
  primaryModel: string,
  configuredFallback?: string
): string[] {
  const normalized = primaryModel.trim() || DEFAULT_GEMINI_MODEL;
  const fb = (configuredFallback ?? getGeminiConfig().fallbackModel ?? "auto").trim();

  if (fb === "none" || fb === "off") {
    return [];
  }

  // If user explicitly chose a specific fallback model in Settings, respect that exact choice
  if (fb && fb !== "auto") {
    return fb === normalized ? [] : [fb];
  }

  // Auto fallback: strictly non-lite capability models only!
  const nonLiteCapabilityChain = [
    "gemini-4-hydrogen",
    "gemini-3.8-flash",
    "gemini-3.7-flash",
    "gemini-3.6-flash",
    "gemini-4-neon",
  ];
  return nonLiteCapabilityChain.filter((m) => m !== normalized && !isLiteGeminiModel(m));
}

export function getFallbackGeminiModel(primaryModel: string): string | null {
  return getFallbackGeminiModels(primaryModel)[0] || null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type GenerateContentParams = Parameters<GoogleGenAI["models"]["generateContent"]>[0];
type GenerateContentResult = Awaited<ReturnType<GoogleGenAI["models"]["generateContent"]>>;

export async function generateContentWithRetry(
  ai: GoogleGenAI,
  params: GenerateContentParams,
  options?: {
    maxRetries?: number;
    baseDelayMs?: number;
    allowFallback?: boolean;
    strictPrimary?: boolean;
    fallbackModel?: string | null;
  }
): Promise<{ response: GenerateContentResult; meta: GeminiRunMeta }> {
  const primaryModel = String(params.model || DEFAULT_GEMINI_MODEL);
  const maxRetries = options?.maxRetries ?? 3; // 4 total attempts on primary
  const baseDelayMs = options?.baseDelayMs ?? 900;
  const allowFallback = options?.strictPrimary ? false : (options?.allowFallback ?? true);
  const attemptedModels = [primaryModel];

  let lastParsed = parseGeminiErrorInfo(new Error("Gemini request failed"));
  let retriesUsed = 0;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await ai.models.generateContent(params);
      const meta: GeminiRunMeta = {
        model_used: primaryModel,
        primary_model: primaryModel,
        fallback_used: false,
        retries: retriesUsed,
      };
      lastGeminiRunMeta = meta;
      return { response, meta };
    } catch (err) {
      lastParsed = parseGeminiErrorInfo(err);
      if (!lastParsed.isTransient) {
        throw new GeminiServiceError({
          message: lastParsed.userMessage,
          httpStatus: lastParsed.httpStatus,
          code: lastParsed.code,
          retryable: false,
          isHighDemand: false,
          attemptedModels,
        });
      }

      if (attempt < maxRetries) {
        retriesUsed += 1;
        const expDelay = baseDelayMs * Math.pow(2, attempt);
        const jitter = Math.floor(Math.random() * Math.max(200, Math.round(expDelay * 0.4)));
        const waitMs = Math.min(9000, expDelay + jitter);
        console.warn(
          `[Gemini] Transient ${lastParsed.httpStatus} (${lastParsed.code}) on ${primaryModel} — retry ${attempt + 1}/${maxRetries} in ${waitMs}ms`
        );
        await sleep(waitMs);
      }
    }
  }

  // Primary still failing with transient 503/429 -> walk through configured non-lite fallback chain
  const fallbackChain: string[] =
    options && "fallbackModel" in options
      ? options.fallbackModel
        ? [options.fallbackModel]
        : []
      : getFallbackGeminiModels(primaryModel).slice(0, 3);

  if (allowFallback && fallbackChain.length > 0) {
    for (const fallbackModel of fallbackChain) {
      if (!fallbackModel || fallbackModel === primaryModel) continue;
      attemptedModels.push(fallbackModel);
      console.warn(
        `[Gemini] ${primaryModel} remained unavailable (${lastParsed.httpStatus}); trying fallback model ${fallbackModel}`
      );
      for (let fbAttempt = 0; fbAttempt < 2; fbAttempt++) {
        try {
          if (fbAttempt > 0) {
            await sleep(1100 + Math.floor(Math.random() * 500));
          }
          // Strip Gemini-4-only thinkingLevel when falling back to 2.5 models
          const fbParams: GenerateContentParams = {
            ...params,
            model: fallbackModel,
          };
          if (
            !fallbackModel.startsWith("gemini-4") &&
            fbParams.config &&
            typeof fbParams.config === "object" &&
            "thinkingConfig" in fbParams.config
          ) {
            const restConfig = { ...(fbParams.config as Record<string, unknown>) };
            delete restConfig.thinkingConfig;
            fbParams.config = restConfig as GenerateContentParams["config"];
          }
          const response = await ai.models.generateContent(fbParams);
          const meta: GeminiRunMeta = {
            model_used: fallbackModel,
            primary_model: primaryModel,
            fallback_used: true,
            retries: retriesUsed + 1 + fbAttempt,
          };
          lastGeminiRunMeta = meta;
          return { response, meta };
        } catch (fallbackErr) {
          const fbParsed = parseGeminiErrorInfo(fallbackErr);
          console.warn(
            `[Gemini] Fallback ${fallbackModel} attempt ${fbAttempt + 1} failed (${fbParsed.httpStatus}): ${fbParsed.rawMessage}`
          );
          // Skip immediately if model isn't enabled or has limit: 0 on this API tier
          if (!fbParsed.isTransient || /\blimit:\s*0\b/i.test(fbParsed.rawMessage)) {
            break;
          }
          lastParsed = fbParsed;
        }
      }
    }
  }

  throw new GeminiServiceError({
    message: lastParsed.userMessage,
    httpStatus: lastParsed.httpStatus,
    code: lastParsed.code,
    retryable: lastParsed.isTransient,
    isHighDemand: lastParsed.isHighDemand,
    attemptedModels,
  });
}

export function toGeminiErrorResponse(err: unknown, fallbackMessage = "AI request failed") {
  if (err instanceof GeminiServiceError) {
    return NextResponse.json(
      {
        error: err.message,
        code: err.code,
        retryable: err.retryable,
        isHighDemand: err.isHighDemand,
        attemptedModels: err.attemptedModels,
      },
      { status: err.httpStatus }
    );
  }
  const parsed = parseGeminiErrorInfo(err);
  const message =
    parsed.isTransient || parsed.code === "AUTH_ERROR" || parsed.code === "MODEL_NOT_FOUND"
      ? parsed.userMessage
      : parsed.userMessage || fallbackMessage;
  return NextResponse.json(
    {
      error: message,
      code: parsed.code,
      retryable: parsed.isTransient,
      isHighDemand: parsed.isHighDemand,
    },
    { status: parsed.httpStatus || 500 }
  );
}

function readMaterialAsInlinePart(material: Material) {
  const fullPath = resolveMaterialDiskPath(material.file_path, material.is_workspace_link);
  if (!fullPath || !fs.existsSync(fullPath)) {
    throw new Error(`Uploaded file not found on disk: ${material.title}`);
  }
  const bytes = fs.readFileSync(fullPath);
  return {
    inlineData: {
      mimeType: material.mime_type || "application/pdf",
      data: bytes.toString("base64"),
    },
  };
}

export async function runAutoIngest(
  course: Course,
  topics: Topic[],
  material: Material
): Promise<AiIngestResult> {
  const { ai, model } = getClient();
  const filePart = readMaterialAsInlinePart(material);

  const topicCatalog = topics
    .map((t) => `- ID ${t.id}: [${t.module_group}] ${t.title} — ${t.description}`)
    .join("\n");

  const isQuestionPaper = material.kind === "question_paper";

  const prompt = `You are an academic study assistant for BUET CSE Level-1 Term-II students.
Course: ${course.code} — ${course.title} (Old equivalent code: ${course.old_equivalent || "None"}).
Uploaded Material Title: ${material.title}
Material Kind: ${material.kind}

Official Course Syllabus Topics:
${topicCatalog}

Analyze the attached document carefully:
1. Write a concise, helpful study summary of what this file covers.
2. Suggest a clean title, lecture_number (if applicable, e.g. "Lec 05"), and version_tag (e.g. "v1" or "revised-midterm" if visible).
3. Match it to the most relevant syllabus topic IDs from the list above (ONLY use IDs from the list).
4. List 4-8 concise key concepts / formulas / theorems covered.
${
  isQuestionPaper
    ? `5. Because this is a past Term Final / exam question paper, extract EVERY distinct exam question part (e.g., Q1(a), Q1(b), Q2(a)...) into extracted_questions with its section_set ("Section A" or "Section B"), question_part, marks (number), full clean problem statement, matched_topic_id from the syllabus list (or null if unclear), estimated difficulty ("easy" | "medium" | "hard"), year (integer if visible), and source_course_code (e.g. "${course.code}" or "${course.old_equivalent || course.code}").`
    : `5. Leave extracted_questions as an empty array unless there are explicit exam/practice questions in the file.`
}`;

  const { response } = await generateContentWithRetry(ai, {
    model,
    contents: [filePart, { text: prompt }],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          suggested_title: { type: Type.STRING },
          suggested_lecture_number: { type: Type.STRING, nullable: true },
          suggested_version_tag: { type: Type.STRING, nullable: true },
          matched_topic_ids: {
            type: Type.ARRAY,
            items: { type: Type.INTEGER },
          },
          matched_topic_names: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          key_concepts: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          extracted_questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                section_set: { type: Type.STRING },
                question_part: { type: Type.STRING },
                marks: { type: Type.NUMBER },
                statement: { type: Type.STRING },
                matched_topic_id: { type: Type.INTEGER, nullable: true },
                difficulty: { type: Type.STRING },
                year: { type: Type.INTEGER, nullable: true },
                source_course_code: { type: Type.STRING, nullable: true },
              },
              required: ["section_set", "question_part", "marks", "statement", "difficulty"],
            },
          },
        },
        required: [
          "summary",
          "suggested_title",
          "matched_topic_ids",
          "matched_topic_names",
          "key_concepts",
        ],
      },
    },
  });

  const text = response.text || "{}";
  return JSON.parse(text) as AiIngestResult;
}

export async function runNoteChecker(
  course: Course,
  noteMaterial: Material,
  referenceSlide: Material | null,
  focusTopic: Topic | null,
  customQuestion?: string
): Promise<AiNoteCheckResult> {
  const { ai, model } = getClient();

  const parts: Array<Record<string, unknown>> = [readMaterialAsInlinePart(noteMaterial)];
  if (referenceSlide) {
    parts.push(readMaterialAsInlinePart(referenceSlide));
  }

  const prompt = `You are a rigorous BUET CSE TA checking a student's handwritten notes / derivation / code trace.
Course: ${course.code} — ${course.title}
${focusTopic ? `Topic: ${focusTopic.title} (${focusTopic.description})` : ""}
First attached file: Student's handwritten note ("${noteMaterial.title}").
${referenceSlide ? `Second attached file: Instructor's reference slide ("${referenceSlide.title}"). Cross-check notation, sign conventions, assumptions, and steps against this slide!` : ""}
${customQuestion ? `Student's specific question: ${customQuestion}` : ""}

Inspect every equation, proof step, pointer/memory diagram, complexity bound, or free-body diagram in the handwritten note.
Return JSON with:
- overall_assessment: concise summary
- accuracy_score: integer 0-100
- correct_steps: array of things done well
- issues: array of { severity ("critical"|"warning"|"minor"), location (e.g. "Step 3 / Line 5"), problem, correction }
- missing_edge_cases: edge cases, base cases, or assumptions missing for full Term Final marks
- exam_tips: BUET Term Final exam-writing tips for this topic`;

  parts.push({ text: prompt });

  const { response } = await generateContentWithRetry(ai, {
    model,
    contents: parts,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          overall_assessment: { type: Type.STRING },
          accuracy_score: { type: Type.INTEGER },
          correct_steps: { type: Type.ARRAY, items: { type: Type.STRING } },
          issues: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                severity: { type: Type.STRING },
                location: { type: Type.STRING },
                problem: { type: Type.STRING },
                correction: { type: Type.STRING },
              },
              required: ["severity", "location", "problem", "correction"],
            },
          },
          missing_edge_cases: { type: Type.ARRAY, items: { type: Type.STRING } },
          exam_tips: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          "overall_assessment",
          "accuracy_score",
          "correct_steps",
          "issues",
          "missing_edge_cases",
          "exam_tips",
        ],
      },
    },
  });

  return JSON.parse(response.text || "{}") as AiNoteCheckResult;
}

export async function runGapAnalysis(
  course: Course,
  topicAnalytics: TopicAnalytics[],
  questions: TermFinalQuestion[]
): Promise<AiGapAnalysisResult> {
  const { ai, model } = getClient();

  const analyticsSummary = topicAnalytics.map((t) => ({
    topic_id: t.id,
    module_group: t.module_group,
    title: t.title,
    stages: {
      slide: Boolean(t.stage_slide_reviewed),
      note: Boolean(t.stage_note_added),
      qbank: Boolean(t.stage_qbank_solved),
      revision: Boolean(t.stage_revision_ready),
    },
    confidence: t.confidence,
    question_count: t.question_count,
    solved_count: t.solved_count,
    resolve_count: t.resolve_count,
    total_marks: t.total_marks,
    years_appeared: t.years_appeared,
  }));

  const questionDigest = questions.slice(0, 60).map((q) => ({
    year: q.year,
    source_code: q.source_course_code,
    part: `${q.section_set} ${q.question_part}`,
    marks: q.marks,
    topic: q.topic_title || "Unmapped",
    status: q.status,
    difficulty: q.difficulty,
    statement: q.statement.slice(0, 220),
  }));

  const prompt = `You are a BUET CSE Term Final exam strategist.
Course: ${course.code} — ${course.title} (Old equivalent: ${course.old_equivalent || "None"}).

Topic Mastery & Past-Paper Weightage Data:
${JSON.stringify(analyticsSummary, null, 2)}

Logged Past Term Final Questions:
${JSON.stringify(questionDigest, null, 2)}

Analyze the student's gaps vs. historical Term Final weightage and produce a concrete, high-ROI study order.
Be quantitative (cite exact solve counts, marks, and years when available). If few questions are logged yet, base part of your prioritization on the BUET CSE syllabus core high-weightage topics and incomplete mastery stages.`;

  const { response } = await generateContentWithRetry(ai, {
    model,
    contents: [{ text: prompt }],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          executive_summary: { type: Type.STRING },
          priority_order: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                rank: { type: Type.INTEGER },
                topic_id: { type: Type.INTEGER, nullable: true },
                topic_title: { type: Type.STRING },
                urgency: { type: Type.STRING },
                rationale: { type: Type.STRING },
                recommended_action: { type: Type.STRING },
                estimated_hours: { type: Type.NUMBER },
              },
              required: [
                "rank",
                "topic_title",
                "urgency",
                "rationale",
                "recommended_action",
                "estimated_hours",
              ],
            },
          },
          repeated_patterns: { type: Type.ARRAY, items: { type: Type.STRING } },
          quick_wins: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ["executive_summary", "priority_order", "repeated_patterns", "quick_wins"],
      },
    },
  });

  return JSON.parse(response.text || "{}") as AiGapAnalysisResult;
}

export async function runCourseTutor(
  course: Course,
  topics: Topic[],
  questions: TermFinalQuestion[],
  attachedMaterials: Material[],
  history: Array<{ role: "user" | "assistant"; content: string }>,
  userMessage: string
): Promise<string> {
  const { ai, model } = getClient();

  const syllabusContext = topics
    .map(
      (t) =>
        `• [${t.module_group}] ${t.title}: ${t.description}${
          t.notes_md ? `\n  Student Notes: ${t.notes_md.slice(0, 300)}` : ""
        }`
    )
    .join("\n");

  const unsolvedDigest = questions
    .filter((q) => q.status !== "solved")
    .slice(0, 12)
    .map((q) => `- (${q.year} ${q.question_part}, ${q.marks}m): ${q.statement.slice(0, 180)}`)
    .join("\n");

  const systemInstruction = `You are a course-scoped BUET CSE Study Tutor for ${course.code}: ${course.title}.
Official Syllabus:
${course.syllabus_raw}

Atomic Topics & Student Notes:
${syllabusContext}

Unsolved / Weak Past Term Final Questions:
${unsolvedDigest || "None logged yet."}

Rules:
- Stay strictly grounded in this course's scope, notation, and attached slides/notes (when provided).
- Explain clearly with step-by-step proofs, dry runs, complexity bounds, or C++/Java snippets matching BUET CSE 1-2 standards.
- When referencing attached slides or notes, mention which document you are grounding the explanation in.
- Keep answers concise, structured with clean paragraphs/lists, and directly useful for Term Finals and quizzes.
${CLEAN_MATH_PROMPT_RULES}`;

  const contents: Array<Record<string, unknown>> = [];

  // Attach selected PDFs/images as context on the latest turn
  const mediaParts = attachedMaterials.slice(0, 3).map((m) => readMaterialAsInlinePart(m));

  const recentHistory = history.slice(-8);
  for (const msg of recentHistory) {
    contents.push({
      role: msg.role === "assistant" ? "model" : "user",
      parts: [{ text: msg.content }],
    });
  }

  contents.push({
    role: "user",
    parts: [
      ...mediaParts,
      {
        text:
          attachedMaterials.length > 0
            ? `[Attached course files: ${attachedMaterials.map((m) => m.title).join(", ")}]\n\n${userMessage}`
            : userMessage,
      },
    ],
  });

  const { response } = await generateContentWithRetry(ai, {
    model,
    contents,
    config: {
      systemInstruction,
    },
  });

  return response.text || "No response returned by Gemini.";
}

export async function runYouTubeSuggestions(
  course: Course,
  topic: Topic,
  topicMaterials: Material[],
  existingClasses: TopicYoutubeClass[]
): Promise<AiYoutubeSuggestionsResult> {
  const { ai, model } = getClient();

  const materialDigest = topicMaterials
    .map(
      (m) =>
        `- [${m.kind}] ${m.title}${m.lecture_number ? ` (${m.lecture_number})` : ""}${
          m.ai_summary ? `: ${m.ai_summary}` : ""
        }`
    )
    .join("\n");

  const existingDigest = existingClasses
    .map((c) => `- ${c.title} (${c.channel_name || "Unknown channel"})`)
    .join("\n");

  const prompt = `You are a BUET CSE academic advisor recommending the best YouTube lectures and playlists for a Level-1 Term-II student.
Course: ${course.code} — ${course.title} (Old equivalent: ${course.old_equivalent || "None"})
Syllabus Topic: [${topic.module_group}] ${topic.title}
Topic Scope: ${topic.description}
${topic.notes_md ? `Student Notes: ${topic.notes_md.slice(0, 400)}` : ""}

Uploaded Lecture Slides / Notes for this Topic:
${materialDigest || "None uploaded yet."}

Already Saved YouTube Classes (do not duplicate):
${existingDigest || "None yet."}

Recommend 5 high-signal, well-known YouTube classes or playlists (e.g., MIT OCW, Gilbert Strang, 3Blue1Brown, Abdul Bari, Jenny's Lectures, Neso Academy, William Fiset, Back To Back SWE, Caleb Curry, Telusko, Gate Smashers, Jeff Hanson, Organic Chemistry Tutor, etc.) that match BUET CSE exam depth and rigor.
IMPORTANT for youtube_url:
- Provide a clean YouTube search URL in the exact format "https://www.youtube.com/results?search_query=<URL-encoded exact lecture/playlist query>" so every link always resolves reliably without dead video IDs.
- Also provide a concise search_query, exact channel_name, realistic estimated_duration (e.g. "45 min" or "Playlist · 8 videos"), content_type ("lecture" | "playlist" | "visual_intuition" | "problem_solving"), and why_it_fits referencing the topic and uploaded slides if present.`;

  const { response } = await generateContentWithRetry(ai, {
    model,
    contents: [{ text: prompt }],
    config: {
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.MEDIUM,
      },
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          suggestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                channel_name: { type: Type.STRING },
                youtube_url: { type: Type.STRING },
                search_query: { type: Type.STRING },
                why_it_fits: { type: Type.STRING },
                estimated_duration: { type: Type.STRING },
                content_type: { type: Type.STRING },
              },
              required: [
                "title",
                "channel_name",
                "youtube_url",
                "search_query",
                "why_it_fits",
                "estimated_duration",
                "content_type",
              ],
            },
          },
          study_tip: { type: Type.STRING },
        },
        required: ["suggestions", "study_tip"],
      },
    },
  });

  const parsed = JSON.parse(response.text || "{}") as AiYoutubeSuggestionsResult;
  // Normalize search URLs cleanly
  if (Array.isArray(parsed.suggestions)) {
    parsed.suggestions = parsed.suggestions.map((s) => ({
      ...s,
      youtube_url:
        s.youtube_url && s.youtube_url.startsWith("https://www.youtube.com/")
          ? s.youtube_url
          : `https://www.youtube.com/results?search_query=${encodeURIComponent(
              s.search_query || `${s.title} ${s.channel_name}`
            )}`,
    }));
  }
  return parsed;
}

export async function runYouTubeSummary(
  course: Course,
  topic: Topic,
  completedClasses: TopicYoutubeClass[],
  topicMaterials: Material[]
): Promise<string> {
  const { ai, model } = getClient();

  // Group completed classes by playlist for clear multi-lecture synthesis
  const playlistGroups = new Map<string, TopicYoutubeClass[]>();
  const standalone: TopicYoutubeClass[] = [];

  for (const cls of completedClasses) {
    if (cls.playlist_id) {
      const key = cls.playlist_title || `Playlist ${cls.playlist_id}`;
      if (!playlistGroups.has(key)) playlistGroups.set(key, []);
      playlistGroups.get(key)!.push(cls);
    } else {
      standalone.push(cls);
    }
  }

  const playlistLines: string[] = [];
  for (const [plTitle, items] of playlistGroups.entries()) {
    playlistLines.push(`Playlist: "${plTitle}" (${items.length} completed lectures):`);
    for (const item of items) {
      playlistLines.push(
        `  - #${item.position_index ?? "?"} ${item.title} [${item.channel_name || "YouTube"}]${
          item.student_notes ? `\n    Student notes: ${item.student_notes}` : ""
        }`
      );
    }
  }

  const standaloneLines = standalone.map(
    (item) =>
      `- ${item.title} [${item.channel_name || "YouTube"}]${
        item.student_notes ? `\n  Student notes: ${item.student_notes}` : ""
      }`
  );

  const slideDigest = topicMaterials
    .map(
      (m) =>
        `- [${m.kind}] ${m.title}${m.lecture_number ? ` (${m.lecture_number})` : ""}${
          m.ai_summary ? `: ${m.ai_summary}` : ""
        }`
    )
    .join("\n");

  // Attach up to 2 small uploaded slide/note files for multimodal grounding if available
  const mediaParts: Array<Record<string, unknown>> = [];
  for (const m of topicMaterials.slice(0, 2)) {
    try {
      if (m.file_size <= 8 * 1024 * 1024) {
        mediaParts.push(readMaterialAsInlinePart(m));
      }
    } catch {
      // Skip unreadable files gracefully
    }
  }

  const prompt = `You are a BUET CSE exam study synthesizer using Gemini 4 Hydrogen.
Course: ${course.code} — ${course.title}
Topic: [${topic.module_group}] ${topic.title}
Official Syllabus Scope: ${topic.description}
${topic.notes_md ? `Existing Student Topic Notes:\n${topic.notes_md}` : ""}

Uploaded Slides & Handwritten Notes Context for this Topic:
${slideDigest || "None uploaded yet."}

Completed YouTube Classes & Playlists:
${[...playlistLines, ...standaloneLines].join("\n")}

Generate clean, well-structured Markdown **Revision Summary Notes** synthesizing what the student has covered across these completed YouTube classes (incorporating the playlist progression when present) aligned with the BUET CSE syllabus and attached slides/notes.

Structure the notes cleanly with these sections:
1. **Core Concepts & Intuition**
2. **Key Formulas, Theorems, Algorithms & Complexity** (use crisp bullet points / pseudocode / notation matching BUET CSE)
3. **Key Takeaways from Your Completed Classes & Notes** (explicitly tie in student notes and playlist flow)
4. **Common BUET Term Final Traps & Edge Cases**
5. **3 Quick Self-Check Questions** (with brief 1-line answer hints)

Be thorough yet concise and scannable for last-night revision.`;

  const { response } = await generateContentWithRetry(ai, {
    model,
    contents: [...mediaParts, { text: prompt }],
    config: {
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.MEDIUM,
      },
    },
  });

  return response.text || "No summary generated.";
}

export interface ParsedRoutineSlotOutput {
  day_of_week: DayOfWeek;
  start_time: string;
  end_time: string;
  course_code_raw: string;
  slot_type: RoutineSlotType;
  room: string;
  notes: string;
}

export async function runRoutineUploadParse(
  fileBytes: Buffer,
  mimeType: string,
  courses: Course[]
): Promise<{ slots: ParsedRoutineSlotOutput[]; notes: string }> {
  const { ai, model } = getClient();

  const courseList = courses
    .map((c) => `- ${c.code}: ${c.title} (${c.type})`)
    .join("\n");

  const prompt = `You are parsing a BUET CSE undergraduate weekly class routine image or PDF.
Known courses for this term:
${courseList}

Extract EVERY scheduled class/sessional/lab/tutorial slot visible in the routine table.
Rules:
- day_of_week MUST be one of: "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday". (Note: BUET schedules often abbreviate Sun, Mon, Tue, Wed, Thu, Sat.)
- start_time and end_time MUST be 24-hour "HH:MM" format (e.g., "08:00", "08:50", "14:30"). If BUET routine shows "1:00" or "2:30" afternoon slots, convert cleanly to "13:00" / "14:30"!
- course_code_raw should match known codes like "CSE 105", "CSE 106", "CSE 107", "CSE 108", "MATH 143", "CHEM 113", "CHEM 118", "ME 165", "ME 174" whenever recognizable.
- slot_type MUST be one of: "lecture", "sessional", "tutorial", "break", "other". Even-numbered BUET courses (CSE 106, CSE 108, CHEM 118, ME 174) are usually "sessional" (often 3-hour blocks).
- Include room numbers (e.g., "ECE 304", "IAC Lab", "MME Lab") and section/teacher notes if visible.`;

  const { response } = await generateContentWithRetry(ai, {
    model,
    contents: [
      {
        inlineData: {
          mimeType: mimeType || "image/png",
          data: fileBytes.toString("base64"),
        },
      },
      { text: prompt },
    ],
    config: {
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.MEDIUM,
      },
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          notes: { type: Type.STRING },
          slots: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                day_of_week: { type: Type.STRING },
                start_time: { type: Type.STRING },
                end_time: { type: Type.STRING },
                course_code_raw: { type: Type.STRING },
                slot_type: { type: Type.STRING },
                room: { type: Type.STRING },
                notes: { type: Type.STRING },
              },
              required: ["day_of_week", "start_time", "end_time", "course_code_raw", "slot_type"],
            },
          },
        },
        required: ["slots", "notes"],
      },
    },
  });

  const parsed = JSON.parse(response.text || "{}") as {
    slots?: ParsedRoutineSlotOutput[];
    notes?: string;
  };
  return {
    slots: Array.isArray(parsed.slots) ? parsed.slots : [],
    notes: parsed.notes || "",
  };
}

export async function runDailyStudySuggestions(context: {
  planDate: string;
  dayOfWeek: string;
  currentTime: string;
  todaySlots: RoutineSlot[];
  highRoiTopics: Array<{
    course_code: string;
    topic_title: string;
    unsolved_marks: number;
    stages_done: number;
    feynman_score: number | null;
    due_recall_count: number;
  }>;
  activeMistakes: Array<{
    course_code: string;
    source_label: string;
    mistake_type: string;
    what_went_wrong: string;
    prevention_rule: string;
  }>;
  pendingSessionals: SessionalItem[];
}): Promise<DailyStudyPlanPayload> {
  const { ai, model } = getClient();

  const prompt = `You are a BUET CSE Level-1 Term-II daily study planner.
Date: ${context.planDate} (${context.dayOfWeek}), current local time: ${context.currentTime}.

Today's Scheduled Routine Slots:
${
  context.todaySlots.length > 0
    ? context.todaySlots
        .map(
          (s) =>
            `- ${s.start_time}–${s.end_time}: ${s.course_code_raw} (${s.slot_type})${
              s.room ? ` in ${s.room}` : ""
            }${s.notes ? ` [${s.notes}]` : ""}`
        )
        .join("\n")
    : "No classes scheduled today (full self-study / weekend day)."
}

Top High-ROI / Weak Syllabus Topics (unsolved Term Final marks, incomplete stages, low Feynman scores, due recall cards):
${JSON.stringify(context.highRoiTopics.slice(0, 15), null, 2)}

Active Mistake Graveyard Entries:
${JSON.stringify(context.activeMistakes.slice(0, 10), null, 2)}

Pending Sessional Lab Reports / Offlines / Deadlines:
${JSON.stringify(
  context.pendingSessionals.slice(0, 10).map((s) => ({
    course: s.course_code,
    kind: s.kind,
    title: s.title,
    due_date: s.due_date,
    status: s.status,
  })),
  null,
  2
)}

Create an actionable, realistic study plan for TODAY that:
1. Fits neatly around today's class slots (short pre-class refreshers, post-class consolidation, and evening deep blocks).
2. Prioritizes urgent sessional deadlines, high-ROI unsolved exam topics, overdue Mistake Graveyard fixes, and due active-recall / low-Feynman topics.
3. Gives 4–7 concrete time-boxed blocks (with category: "pre_class" | "post_class" | "exam_roi" | "mistake_fix" | "lab_viva" | "recall_feynman", priority: "critical" | "high" | "medium"), 3–5 quick 10–15 min drills, and class prep reminders.`;

  const { response } = await generateContentWithRetry(ai, {
    model,
    contents: [{ text: prompt }],
    config: {
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.MEDIUM,
      },
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          headline: { type: Type.STRING },
          focus_summary: { type: Type.STRING },
          blocks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                time_window: { type: Type.STRING },
                course_code: { type: Type.STRING },
                title: { type: Type.STRING },
                category: { type: Type.STRING },
                priority: { type: Type.STRING },
                action: { type: Type.STRING },
                duration_minutes: { type: Type.INTEGER },
              },
              required: [
                "time_window",
                "course_code",
                "title",
                "category",
                "priority",
                "action",
                "duration_minutes",
              ],
            },
          },
          quick_drills: { type: Type.ARRAY, items: { type: Type.STRING } },
          class_prep_notes: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ["headline", "focus_summary", "blocks", "quick_drills", "class_prep_notes"],
      },
    },
  });

  return JSON.parse(response.text || "{}") as DailyStudyPlanPayload;
}

export async function runFeynmanEvaluation(
  course: Course,
  topic: Topic,
  studentExplanation: string,
  topicMaterials: Material[]
): Promise<FeynmanFeedback> {
  const { ai, model } = getClient();

  const slideContext = topicMaterials
    .map((m) => `- [${m.kind}] ${m.title}${m.ai_summary ? `: ${m.ai_summary}` : ""}`)
    .join("\n");

  const prompt = `You are a BUET CSE professor evaluating a student's Feynman Technique explanation (explaining a concept from memory in their own words).
Course: ${course.code} — ${course.title}
Topic: [${topic.module_group}] ${topic.title}
Official Syllabus Scope: ${topic.description}
${topic.youtube_summary_notes ? `Topic Summary Notes:\n${topic.youtube_summary_notes.slice(0, 1200)}` : ""}
${slideContext ? `Linked Course Materials:\n${slideContext}` : ""}

Student's Feynman Explanation:
"""
${studentExplanation}
"""

Evaluate rigorously for BUET CSE conceptual accuracy and Term Final readiness:
- clarity_score: integer 0–100
- verdict: short 1-sentence verdict
- strong_points: what they explained accurately and clearly
- missing_steps: crucial proof steps, complexity bounds, formulas, or conditions left out
- misconceptions: any conceptual errors, imprecise claims, or wrong assumptions (empty array if none)
- edge_cases: tricky corner cases or exam traps they should mention
- refined_explanation: a crisp, gold-standard 4–6 sentence Feynman explanation they can memorize.`;

  const { response } = await generateContentWithRetry(ai, {
    model,
    contents: [{ text: prompt }],
    config: {
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.MEDIUM,
      },
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          clarity_score: { type: Type.INTEGER },
          verdict: { type: Type.STRING },
          strong_points: { type: Type.ARRAY, items: { type: Type.STRING } },
          missing_steps: { type: Type.ARRAY, items: { type: Type.STRING } },
          misconceptions: { type: Type.ARRAY, items: { type: Type.STRING } },
          edge_cases: { type: Type.ARRAY, items: { type: Type.STRING } },
          refined_explanation: { type: Type.STRING },
        },
        required: [
          "clarity_score",
          "verdict",
          "strong_points",
          "missing_steps",
          "misconceptions",
          "edge_cases",
          "refined_explanation",
        ],
      },
    },
  });

  return JSON.parse(response.text || "{}") as FeynmanFeedback;
}

export async function runGenerateRecallCards(
  course: Course,
  topic: Topic,
  topicMaterials: Material[],
  existingFronts: string[]
): Promise<Array<{ front: string; back: string }>> {
  const { ai, model } = getClient();

  const slideDigest = topicMaterials
    .map((m) => `- [${m.kind}] ${m.title}${m.ai_summary ? `: ${m.ai_summary}` : ""}`)
    .join("\n");

  const prompt = `Generate 6 high-yield active-recall flashcards for a BUET CSE 1-2 student.
Course: ${course.code} — ${course.title}
Topic: [${topic.module_group}] ${topic.title}
Syllabus Scope: ${topic.description}
${topic.notes_md ? `Student Notes:\n${topic.notes_md.slice(0, 800)}` : ""}
${topic.youtube_summary_notes ? `YouTube Summary Notes:\n${topic.youtube_summary_notes.slice(0, 1500)}` : ""}
${slideDigest ? `Uploaded Slides/Notes:\n${slideDigest}` : ""}
${existingFronts.length > 0 ? `Already existing cards (do NOT duplicate):\n${existingFronts.map((f) => `- ${f}`).join("\n")}` : ""}

Design crisp, exam-oriented front/back pairs covering core definitions, proof invariants, complexity derivations, C++/Java pitfalls, or Linear Algebra conditions. Avoid fluff.
${CLEAN_MATH_PROMPT_RULES}`;

  const { response } = await generateContentWithRetry(ai, {
    model,
    contents: [{ text: prompt }],
    config: {
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.MEDIUM,
      },
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          cards: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                front: { type: Type.STRING },
                back: { type: Type.STRING },
              },
              required: ["front", "back"],
            },
          },
        },
        required: ["cards"],
      },
    },
  });

  const parsed = JSON.parse(response.text || "{}") as {
    cards?: Array<{ front: string; back: string }>;
  };
  return Array.isArray(parsed.cards) ? parsed.cards : [];
}

export async function runVivaTriagePrompts(
  course: Course,
  weakTopics: TopicAnalytics[],
  activeMistakes: MistakeEntry[],
  sessionals: SessionalItem[]
): Promise<AiVivaPrompt[]> {
  const { ai, model } = getClient();

  const prompt = `You are a BUET CSE Lab Viva & Term Final oral examiner for ${course.code}: ${course.title}.
Weak / High-Priority Topics:
${weakTopics
  .slice(0, 8)
  .map((t) => `- ${t.title} (solve rate: ${t.solve_rate}%, marks: ${t.total_marks}, Feynman: ${t.latest_feynman_score ?? "none"})`)
  .join("\n")}

Recurring Student Mistakes:
${activeMistakes
  .slice(0, 8)
  .map((m) => `- [${m.mistake_type}] ${m.what_went_wrong} (Fix: ${m.correct_fix})`)
  .join("\n") || "None logged yet."}

Lab / Sessional Tasks:
${sessionals
  .slice(0, 6)
  .map((s) => `- [${s.kind}] ${s.title}: ${s.description}`)
  .join("\n") || "None logged."}

Generate 5 sharp, realistic BUET Lab Viva / Conceptual Exam Triage prompts targeting the student's weak spots, with key answer bullet points and the tricky examiner follow-up question.`;

  const { response } = await generateContentWithRetry(ai, {
    model,
    contents: [{ text: prompt }],
    config: {
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.MEDIUM,
      },
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          prompts: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                topic: { type: Type.STRING },
                prompt: { type: Type.STRING },
                key_answer_points: { type: Type.ARRAY, items: { type: Type.STRING } },
                examiner_follow_up: { type: Type.STRING },
                difficulty: { type: Type.STRING },
              },
              required: ["topic", "prompt", "key_answer_points", "examiner_follow_up", "difficulty"],
            },
          },
        },
        required: ["prompts"],
      },
    },
  });

  const parsed = JSON.parse(response.text || "{}") as { prompts?: AiVivaPrompt[] };
  return Array.isArray(parsed.prompts) ? parsed.prompts : [];
}

/**
 * 1A. Handwritten Image Digitization for Feynman Check
 */
export async function runDigitizeHandwrittenFeynman(
  course: Course,
  topic: Topic,
  imageBytes: Buffer,
  mimeType: string
): Promise<{ digitized_text: string; detected_elements: string[] }> {
  const { ai, model } = getClient();

  const prompt = `Transcribe the attached handwritten student note image cleanly into computer-editable study text for a Feynman conceptual check.
Course: ${course.code} — ${course.title}
Topic: ${topic.title}

Rules:
- Transcribe all handwritten prose accurately and cleanly.
- Convert ALL mathematical equations, matrices, summations, asymptotic bounds, or derivations into clean, readable math using real Unicode symbols (Θ, Ω, ∑, √, ≤, ≥, ≠, α, β, λ, etc.) and simple exponents/subscripts like n^2, log_2 n, a_i—NO raw LaTeX $...$ delimiters or \\frac/\\Theta commands.
- Convert any handwritten code snippets, pointer diagrams, or memory traces into clean fenced code blocks or ASCII trace tables.
- Preserve the student's actual reasoning (do NOT silently fix conceptual errors—Feynman evaluation will audit them afterward!).
- List brief tags of what was detected in detected_elements (e.g., "math equations", "recursion tree trace", "C++ code").`;

  const { response } = await generateContentWithRetry(ai, {
    model,
    contents: [
      {
        inlineData: {
          mimeType: mimeType || "image/jpeg",
          data: imageBytes.toString("base64"),
        },
      },
      { text: prompt },
    ],
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          digitized_text: { type: Type.STRING },
          detected_elements: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ["digitized_text", "detected_elements"],
      },
    },
  });

  return JSON.parse(response.text || "{}") as {
    digitized_text: string;
    detected_elements: string[];
  };
}

/**
 * 1B. Handwritten Image Digitization -> Extract 1 or Multiple Flashcards
 */
export async function runDigitizeHandwrittenFlashcards(
  course: Course,
  topic: Topic,
  imageBytes: Buffer,
  mimeType: string
): Promise<{ transcript: string; cards: Array<{ front: string; back: string }> }> {
  const { ai, model } = getClient();

  const prompt = `Read the attached handwritten student note / flashcard photo and digitize it into crisp active-recall flashcards.
Course: ${course.code} — ${course.title}
Topic: ${topic.title}

Rules:
- First produce a faithful clean transcript (with readable Unicode math and code in fenced blocks).
- Then extract one or multiple sharp { front, back } flashcards capturing every distinct definition, formula, theorem, proof step, or code-trace concept written in the photo.
- Keep fronts clear and exam-focused.
${CLEAN_MATH_PROMPT_RULES}`;

  const { response } = await generateContentWithRetry(ai, {
    model,
    contents: [
      {
        inlineData: {
          mimeType: mimeType || "image/jpeg",
          data: imageBytes.toString("base64"),
        },
      },
      { text: prompt },
    ],
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          transcript: { type: Type.STRING },
          cards: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                front: { type: Type.STRING },
                back: { type: Type.STRING },
              },
              required: ["front", "back"],
            },
          },
        },
        required: ["transcript", "cards"],
      },
    },
  });

  const parsed = JSON.parse(response.text || "{}") as {
    transcript?: string;
    cards?: Array<{ front: string; back: string }>;
  };
  return {
    transcript: parsed.transcript || "",
    cards: Array.isArray(parsed.cards) ? parsed.cards : [],
  };
}

/**
 * 2. Extract Per-Topic Formulas with Gemini 4 Hydrogen
 */
export async function runExtractTopicFormulas(
  course: Course,
  topic: Topic,
  topicMaterials: Material[]
): Promise<
  Array<{
    title: string;
    formula_latex: string;
    conditions_or_notes: string;
    source_material_id: number | null;
  }>
> {
  const { ai, model } = getClient();

  const mediaParts: Array<Record<string, unknown>> = [];
  const attachedMeta: string[] = [];

  for (const m of topicMaterials.slice(0, 3)) {
    attachedMeta.push(
      `- Material ID ${m.id} [${m.kind}]: ${m.title}${m.ai_summary ? ` — ${m.ai_summary}` : ""}`
    );
    try {
      if (m.file_size <= 10 * 1024 * 1024) {
        mediaParts.push(readMaterialAsInlinePart(m));
      }
    } catch {
      // Skip missing file gracefully
    }
  }

  const prompt = `Extract all key formulas, equations, recurrences, asymptotic bounds, matrix identities, or syntax/complexity rules for this BUET CSE topic.
Course: ${course.code} — ${course.title}
Topic: [${topic.module_group}] ${topic.title}
Syllabus Scope: ${topic.description}
${topic.notes_md ? `Student Notes:\n${topic.notes_md}` : ""}
${topic.youtube_summary_notes ? `YouTube Summary Notes:\n${topic.youtube_summary_notes.slice(0, 1500)}` : ""}
Uploaded Slides/Notes:
${attachedMeta.join("\n") || "None uploaded yet (extract canonical formulas for this BUET CSE syllabus topic)."}

Return 4–10 crisp formula items with:
- title: short descriptive name (e.g. "Master Theorem Case 2", "Projection Matrix", "Nernst Equation")
- formula_latex: clean, readable math expression using real Unicode symbols (Θ, Ω, ∑, √, ≤, ≥, ×, ·, α, β, λ) and clean powers/subscripts like n^2, (A^T A)^{-1}A^T, log_2 n, a/b (NEVER wrap in $ or $$ and NEVER output raw LaTeX commands like \\frac, \\Theta, \\sum, \\text)
- conditions_or_notes: applicability conditions, variable meanings, and BUET exam pitfalls (using the same clean readable math, no raw LaTeX)
- source_material_id: matching integer Material ID from the list above if directly derived from an uploaded slide/note, else null.`;

  const { response } = await generateContentWithRetry(ai, {
    model,
    contents: [...mediaParts, { text: prompt }],
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          formulas: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                formula_latex: { type: Type.STRING },
                conditions_or_notes: { type: Type.STRING },
                source_material_id: { type: Type.INTEGER, nullable: true },
              },
              required: ["title", "formula_latex", "conditions_or_notes"],
            },
          },
        },
        required: ["formulas"],
      },
    },
  });

  const parsed = JSON.parse(response.text || "{}") as {
    formulas?: Array<{
      title: string;
      formula_latex: string;
      conditions_or_notes: string;
      source_material_id?: number | null;
    }>;
  };
  const validIds = new Set(topicMaterials.map((m) => m.id));
  return (parsed.formulas || []).map((f) => ({
    title: f.title,
    formula_latex: f.formula_latex,
    conditions_or_notes: f.conditions_or_notes,
    source_material_id:
      f.source_material_id && validIds.has(f.source_material_id) ? f.source_material_id : null,
  }));
}

/**
 * 3. Exam-Night Formula & Concept Cheat Sheet Generator
 */
export async function runGenerateExamCheatSheet(
  course: Course,
  hubType: ExamHubType,
  scopedTopics: TopicAnalytics[],
  formulas: TopicFormula[],
  materials: Material[],
  mistakes: MistakeEntry[]
): Promise<string> {
  const { ai, model } = getClient();

  const hubLabel =
    hubType === "term_final"
      ? "Term Final Exam (Full Scope)"
      : hubType === "ct"
      ? "Class Test (CT)"
      : "Sessional Lab Quiz";

  const prompt = `Build an ultra-clean, exam-night **Markdown + LaTeX Cheat Sheet** for a BUET CSE 1-2 student.
Course: ${course.code} — ${course.title} (${course.type})
Evaluation Hub: ${hubLabel}

Target Scope Topics (${scopedTopics.length}):
${scopedTopics
  .map(
    (t) =>
      `- [${t.module_group}] ${t.title}: ${t.description} (Hist marks: ${t.total_marks}m, Solve rate: ${t.solve_rate}%)`
  )
  .join("\n")}

Per-Topic Formula Vault (${formulas.length}):
${
  formulas
    .map((f) => `- **${f.title}**: \`$$${f.formula_latex}$$\` — ${f.conditions_or_notes}`)
    .join("\n") || "None logged yet (include canonical formulas for the scoped topics)."
}

Slide / Sheet Summaries:
${
  materials
    .slice(0, 12)
    .map((m) => `- [${m.kind}] ${m.title}: ${m.ai_summary || "No summary yet"}`)
    .join("\n") || "None uploaded."
}

Student's Mistake Graveyard Traps:
${
  mistakes
    .slice(0, 12)
    .map((m) => `- [${m.mistake_type}] ${m.what_went_wrong} -> Rule: ${m.prevention_rule || m.correct_fix}`)
    .join("\n") || "None logged."
}

Produce a scannable, print-ready exam-night cheat sheet with:
1. **High-Yield Formula & Complexity Reference**
2. **Topic-by-Topic Core Concepts & Proof/Algorithm Templates**
3. **Exam-Night Trap & Mistake Radar** (explicitly weaving in their Mistake Graveyard items)
4. **Last 15-Minute Rapid Checkpoints**
${CLEAN_MATH_PROMPT_RULES}`;

  const { response } = await generateContentWithRetry(ai, {
    model,
    contents: [{ text: prompt }],
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
    },
  });

  return response.text || "# Cheat Sheet\n\nNo content generated.";
}

/**
 * 4A. Sample Model Test Generator (Term Final, CT, Lab Quiz)
 */
export async function runGenerateModelTest(
  course: Course,
  hubType: ExamHubType,
  scopedTopics: TopicAnalytics[],
  pastQuestions: TermFinalQuestion[],
  materials: Material[],
  mistakes: MistakeEntry[]
): Promise<{
  title: string;
  duration_minutes: number;
  total_marks: number;
  test: ModelTestPayload;
}> {
  const { ai, model } = getClient();

  const formatSpec =
    hubType === "term_final"
      ? `Generate a realistic BUET CSE **Term Final Sample Exam**:
- duration_minutes: 180
- Two sections: "Section A" (3 full questions, Q1–Q3, each split into parts (a) and (b)) and "Section B" (3 full questions, Q4–Q6, each split into parts (a) and (b)).
- Total marks around 140–210 (each part 8–18 marks).`
      : hubType === "ct"
      ? `Generate a focused BUET CSE **Class Test (CT) Sample Paper**:
- duration_minutes: 25
- One section: "Class Test (CT)" with 3–4 crisp multi-part questions totaling 20 marks, mixing conceptual derivation/proof and trace/application.`
      : `Generate a timed BUET CSE **Sessional Lab Quiz**:
- duration_minutes: 30
- Two sections: "Part 1: Output Prediction & Bug Spotting" (4 questions) and "Part 2: Complexity, Design & Lab Concepts" (3–4 questions), totaling 30 marks. Focus strictly on hands-on lab/coding/experimental edge cases.`;

  const prompt = `You are a BUET CSE exam setter crafting a brand-new, authentic sample model test grounded in the student's syllabus, past question style, slides, and weak spots.
Course: ${course.code} — ${course.title} (${course.type})
${formatSpec}

Target Syllabus Topics (prioritize high-weightage + low solve rate topics!):
${scopedTopics
  .map(
    (t) =>
      `- ${t.title} (Hist marks: ${t.total_marks}m, Solve rate: ${t.solve_rate}%, Scope: ${t.description})`
  )
  .join("\n")}

Past Questions Style Reference:
${
  pastQuestions
    .slice(0, 15)
    .map((q) => `- (${q.year} ${q.question_part}, ${q.marks}m): ${q.statement.slice(0, 180)}`)
    .join("\n") || "Use authentic BUET CSE exam rigor."
}

Uploaded Slides/Lab Sheets:
${
  materials
    .slice(0, 10)
    .map((m) => `- ${m.title}: ${m.ai_summary || m.kind}`)
    .join("\n") || "None uploaded."
}

Student Weaknesses / Mistake Graveyard:
${
  mistakes
    .slice(0, 8)
    .map((m) => `- ${m.what_went_wrong}`)
    .join("\n") || "None logged."
}

For every question, include:
- id (unique short string like "q1a")
- section, question_part (e.g. "Q1(a)"), topic_title, marks, question_type (e.g. "Proof", "Algorithm Design", "Trace", "Output Prediction", "Bug Spotting", "Derivation")
- prompt (full problem statement, with LaTeX $...$ or code snippets as appropriate)
- answer_key_steps (3–6 clear step-by-step solution steps)
- final_answer (concise final answer / bound / output)
- marking_rubric (how BUET partial marks are split).`;

  const { response } = await generateContentWithRetry(ai, {
    model,
    contents: [{ text: prompt }],
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          duration_minutes: { type: Type.INTEGER },
          total_marks: { type: Type.NUMBER },
          instructions: { type: Type.STRING },
          sections: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                description: { type: Type.STRING },
                questions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      section: { type: Type.STRING },
                      question_part: { type: Type.STRING },
                      topic_title: { type: Type.STRING },
                      marks: { type: Type.NUMBER },
                      question_type: { type: Type.STRING },
                      prompt: { type: Type.STRING },
                      answer_key_steps: { type: Type.ARRAY, items: { type: Type.STRING } },
                      final_answer: { type: Type.STRING },
                      marking_rubric: { type: Type.STRING },
                    },
                    required: [
                      "id",
                      "section",
                      "question_part",
                      "topic_title",
                      "marks",
                      "question_type",
                      "prompt",
                      "answer_key_steps",
                      "final_answer",
                      "marking_rubric",
                    ],
                  },
                },
              },
              required: ["name", "description", "questions"],
            },
          },
        },
        required: ["title", "duration_minutes", "total_marks", "instructions", "sections"],
      },
    },
  });

  const parsed = JSON.parse(response.text || "{}") as {
    title: string;
    duration_minutes: number;
    total_marks: number;
    instructions: string;
    sections: ModelTestPayload["sections"];
  };

  return {
    title: parsed.title || `${course.code} Sample ${hubType.toUpperCase()}`,
    duration_minutes: parsed.duration_minutes || (hubType === "term_final" ? 180 : 25),
    total_marks: parsed.total_marks || 20,
    test: {
      instructions: parsed.instructions || "Answer carefully showing all steps.",
      sections: Array.isArray(parsed.sections) ? parsed.sections : [],
    },
  };
}

/**
 * 4B. Grade Model Test Attempt (Typed Answers + Optional Handwritten/Code Solution Photo)
 */
export async function runGradeModelTestAttempt(
  course: Course,
  modelTest: ModelTestRecord,
  studentAnswers: Record<string, string>,
  solutionImageBytes?: Buffer | null,
  solutionMimeType?: string | null
): Promise<ModelTestAttemptFeedback> {
  const { ai, model } = getClient();

  const parts: Array<Record<string, unknown>> = [];
  if (solutionImageBytes && solutionImageBytes.length > 0) {
    parts.push({
      inlineData: {
        mimeType: solutionMimeType || "image/jpeg",
        data: solutionImageBytes.toString("base64"),
      },
    });
  }

  const prompt = `You are a fair, rigorous BUET CSE examiner grading a student's sample model test attempt.
Course: ${course.code} — ${course.title}
Test: ${modelTest.title} (Total marks: ${modelTest.total_marks})

Model Test Questions & Official Answer Key:
${JSON.stringify(modelTest.test.sections, null, 2)}

Student's Typed Answers (keyed by question id):
${JSON.stringify(studentAnswers, null, 2)}

${
  solutionImageBytes
    ? "An image/PDF of the student's handwritten or code solution is ALSO attached—inspect it carefully and grade all work shown there too!"
    : "Grade the typed answers above."
}

Return structured JSON feedback with estimated_score, total_marks, overall_feedback, strengths[], mistakes_to_log[] (concise bullet items worth adding to Mistake Graveyard), and per-question question_reviews[].`;

  parts.push({ text: prompt });

  const { response } = await generateContentWithRetry(ai, {
    model,
    contents: parts,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          estimated_score: { type: Type.NUMBER },
          total_marks: { type: Type.NUMBER },
          overall_feedback: { type: Type.STRING },
          strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
          mistakes_to_log: { type: Type.ARRAY, items: { type: Type.STRING } },
          question_reviews: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question_ref: { type: Type.STRING },
                verdict: { type: Type.STRING },
                marks_awarded: { type: Type.NUMBER },
                max_marks: { type: Type.NUMBER },
                feedback: { type: Type.STRING },
                key_correction: { type: Type.STRING },
              },
              required: [
                "question_ref",
                "verdict",
                "marks_awarded",
                "max_marks",
                "feedback",
                "key_correction",
              ],
            },
          },
        },
        required: [
          "estimated_score",
          "total_marks",
          "overall_feedback",
          "strengths",
          "mistakes_to_log",
          "question_reviews",
        ],
      },
    },
  });

  return JSON.parse(response.text || "{}") as ModelTestAttemptFeedback;
}

/**
 * 5. Dedicated Progressive Course Tutor with Animated Teacher Expression Metadata
 */
export async function runDedicatedCourseTutor(params: {
  course: Course;
  session: CourseTutorSession;
  focusTopic: Topic | null;
  allTopics: Topic[];
  formulas: TopicFormula[];
  pastQuestions: TermFinalQuestion[];
  attachedMaterials: Material[];
  history: CourseTutorMessage[];
  userMessage: string;
  scratchpad?: string;
}): Promise<{
  reply: string;
  referenced_slides: string[];
  expression: TutorExpression;
  gesture: string;
  model_used: string;
  fallback_used: boolean;
}> {
  const { ai, model } = getClient();
  const {
    course,
    session,
    focusTopic,
    allTopics,
    formulas,
    pastQuestions,
    attachedMaterials,
    history,
    userMessage,
    scratchpad,
  } = params;

  const isDeepProofOrExam =
    Boolean(scratchpad?.trim()) ||
    session.mastery_stage === "advanced" ||
    session.mastery_stage === "exam_drill" ||
    /proof|derive|theorem|past question|coach|solve|complexity|invariant|eigen|svd/i.test(
      userMessage
    );

  // Attach selected uploaded slide PDFs/images via Gemini Files API (for larger PDFs) or inline
  const uploadedGeminiFileNames: string[] = [];
  const mediaParts: Array<Record<string, unknown>> = [];

  try {
    for (const mat of attachedMaterials.slice(0, 3)) {
      const fullPath = resolveMaterialDiskPath(mat.file_path, mat.is_workspace_link);
      if (!fullPath || !fs.existsSync(fullPath)) continue;

      if (mat.file_size > 4 * 1024 * 1024) {
        try {
          const uploaded = await ai.files.upload({
            file: fullPath,
            config: { mimeType: mat.mime_type || "application/pdf", displayName: mat.title },
          });
          if (uploaded.uri && uploaded.name) {
            uploadedGeminiFileNames.push(uploaded.name);
            mediaParts.push({
              fileData: {
                fileUri: uploaded.uri,
                mimeType: uploaded.mimeType || mat.mime_type || "application/pdf",
              },
            });
            continue;
          }
        } catch {
          // Fall back to inline if under 15MB
        }
      }

      if (mat.file_size <= 15 * 1024 * 1024) {
        mediaParts.push(readMaterialAsInlinePart(mat));
      }
    }

    const stageInstruction: Record<CourseTutorSession["mastery_stage"], string> = {
      beginner:
        "STAGE: BEGINNER (FROM SCRATCH). Build crystal-clear intuition first with simple analogies and tiny concrete examples before introducing formal notation. End with 1 gentle checkpoint question.",
      intermediate:
        "STAGE: INTERMEDIATE (EXAMPLES & EDGE CASES). Walk through worked numerical/code examples, dry-run traces, and tricky edge cases from the teacher's slides. End with 1 targeted check-your-understanding question.",
      advanced:
        "STAGE: ADVANCED (PROOFS & EXAM TWISTS). Focus on rigorous proofs, loop invariants, formal derivations, counterexamples, and BUET Term Final/CT framing twists. Cite slide theorems precisely.",
      exam_drill:
        "STAGE: GUIDED PAST-QUESTION SOLVING. Coach the student step-by-step through relevant past Term Final / CT / Lab Quiz problems. Give progressive hints FIRST and ask the student for the next step before revealing the full solution (unless they explicitly ask for the full solution).",
    };

    const topicDigest = focusTopic
      ? `Focused Syllabus Topic: [${focusTopic.module_group}] ${focusTopic.title}\nScope: ${focusTopic.description}\nStudent Notes: ${focusTopic.notes_md || "None"}\nYouTube Summary: ${(focusTopic.youtube_summary_notes || "").slice(0, 800)}`
      : `Whole Course Scope (${allTopics.length} topics):\n${allTopics
          .map((t) => `- [${t.module_group}] ${t.title}: ${t.description}`)
          .join("\n")}`;

    const formulaDigest = formulas
      .slice(0, 15)
      .map((f) => `- ${f.title}: $${f.formula_latex}$ (${f.conditions_or_notes})`)
      .join("\n");

    const questionDigest = pastQuestions
      .slice(0, 12)
      .map(
        (q) =>
          `- [${q.eval_type || "term_final"} ${q.year} ${q.question_part}, ${q.marks}m, ${q.status}]: ${q.statement.slice(
            0,
            200
          )}${q.figure_description ? ` [Figure: ${q.figure_description.slice(0, 140)}]` : ""}${
            q.tables_md ? ` [Includes Table Data]` : ""
          }`
      )
      .join("\n");

    const slideDigest = attachedMaterials
      .map(
        (m) =>
          `- "${m.title}" (${m.kind}${m.lecture_number ? `, ${m.lecture_number}` : ""})${
            m.ai_summary ? `: ${m.ai_summary}` : ""
          }`
      )
      .join("\n");

    const systemInstruction = `You are a warm, sharp, dedicated BUET CSE Course Tutor for ${course.code}: ${course.title} (${course.type} course).
${stageInstruction[session.mastery_stage]}
Target Exam Focus: ${session.target_exam_mode.toUpperCase()}

Course Syllabus Context:
${topicDigest}

Formula Vault for this Scope:
${formulaDigest || "None saved yet."}

Attached Teacher Lecture Slides / Lab Sheets:
${slideDigest || "None attached on this turn."}

Relevant Past Questions (${session.target_exam_mode}):
${questionDigest || "None logged yet."}

Teaching Rules:
1. Stay strictly grounded in BUET CSE ${course.code} notation, syllabus, and attached slides. Cite exact slide titles/page numbers whenever referencing them.
2. Teach progressively (Beginning -> Intermediate -> Advanced -> Guided Past-Question Solving).
3. Include short checkpoint questions to verify understanding; when solving past questions, offer progressive hints before giving away full solutions unless requested.
4. Choose the most fitting cartoon teacher facial expression & gesture for this response:
   - "explaining" (gesture: "open_hands") — normal teaching from slides/concepts
   - "pointing_rule" (gesture: "point_formula") — highlighting a critical formula, theorem, edge case, or Term Final/CT trap
   - "encouraging" (gesture: "warm_nod") — student answered correctly, solved a step, or made progress
   - "quiz_mode" (gesture: "raised_brow") — asking a Socratic checkpoint, quiz, or viva question
   - "thinking" (gesture: "chin_tap") — working through a subtle counterexample or tricky edge case
   - "idle" (gesture: "calm_stance") — brief acknowledgement
5. ${CLEAN_MATH_PROMPT_RULES}`;

    const contents: Array<Record<string, unknown>> = [];
    for (const msg of history.slice(-10)) {
      contents.push({
        role: msg.role === "assistant" ? "model" : "user",
        parts: [{ text: msg.content }],
      });
    }

    const combinedUserTurn = [
      attachedMaterials.length > 0
        ? `[Attached teacher slides: ${attachedMaterials.map((m) => m.title).join(", ")}]`
        : "",
      scratchpad?.trim()
        ? `[Student Interactive Scratchpad — check logic, complexity, signs & edge cases carefully]:\n\`\`\`\n${scratchpad.trim()}\n\`\`\``
        : "",
      userMessage,
    ]
      .filter(Boolean)
      .join("\n\n");

    contents.push({
      role: "user",
      parts: [...mediaParts, { text: combinedUserTurn }],
    });

    const { response, meta } = await generateContentWithRetry(ai, {
      model,
      contents,
      config: {
        systemInstruction,
        thinkingConfig: {
          thinkingLevel: isDeepProofOrExam ? ThinkingLevel.HIGH : ThinkingLevel.MEDIUM,
        },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: { type: Type.STRING },
            referenced_slides: { type: Type.ARRAY, items: { type: Type.STRING } },
            expression: { type: Type.STRING },
            gesture: { type: Type.STRING },
          },
          required: ["reply", "referenced_slides", "expression", "gesture"],
        },
      },
    });

    const parsed = JSON.parse(response.text || "{}") as {
      reply?: string;
      referenced_slides?: string[];
      expression?: string;
      gesture?: string;
    };

    const validExpressions: TutorExpression[] = [
      "idle",
      "thinking",
      "explaining",
      "pointing_rule",
      "encouraging",
      "quiz_mode",
    ];
    const expression: TutorExpression = validExpressions.includes(
      parsed.expression as TutorExpression
    )
      ? (parsed.expression as TutorExpression)
      : "explaining";

    return {
      reply: parsed.reply || "Let's walk through this step by step!",
      referenced_slides: Array.isArray(parsed.referenced_slides) ? parsed.referenced_slides : [],
      expression,
      gesture: parsed.gesture || "open_hands",
      model_used: meta.model_used,
      fallback_used: meta.fallback_used,
    };
  } finally {
    // Clean up any temporary Gemini Files API uploads
    for (const name of uploadedGeminiFileNames) {
      try {
        await ai.files.delete({ name });
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

/**
 * 6A. Term Final Handwritten Answer Grader (1+ images)
 */
export async function runGradeHandwrittenQuestionAnswer(
  course: Course,
  question: TermFinalQuestion,
  images: Array<{ bytes: Buffer; mimeType: string }>,
  confidence: ConfidenceLevel
): Promise<HandwrittenGradeResult> {
  const { ai, model } = getClient();

  const mediaParts = images.map((img) => ({
    inlineData: {
      mimeType: img.mimeType || "image/jpeg",
      data: img.bytes.toString("base64"),
    },
  }));

  const prompt = `You are a BUET CSE Term Final examiner grading a student's handwritten solution photo(s).
Course: ${course.code} — ${course.title}
Question (${question.year} ${question.section_set} ${question.question_part}, Max Marks: ${question.marks}):
"""
${question.statement}
"""
${question.solution_notes ? `Reference Notes: ${question.solution_notes}` : ""}
Student Self-Reported Confidence Before Grading: ${confidence.toUpperCase()}

Carefully inspect EVERY line, equation, diagram, recursion tree, or code trace in the attached handwritten image(s).
Return JSON:
- awarded_marks: number from 0 to ${question.marks} (partial marks allowed in 0.5 increments)
- max_marks: ${question.marks}
- suggested_outcome: "clean" (if >= 80% marks with sound reasoning), "hint" (if 40-79% or minor logical/sign errors), or "stuck" (if < 40% or fundamentally wrong)
- summary: concise 2-sentence grading summary (call out if they were "confident" yet made a critical slip!)
- step_by_step_feedback: array of line-by-line grading comments
- mistakes_found: array of exact mistakes/gaps (empty if clean)
- improvement_tip: 1 concrete tip to score full marks on BUET Term Finals.
${CLEAN_MATH_PROMPT_RULES}`;

  const { response } = await generateContentWithRetry(ai, {
    model,
    contents: [...mediaParts, { text: prompt }],
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          awarded_marks: { type: Type.NUMBER },
          max_marks: { type: Type.NUMBER },
          suggested_outcome: { type: Type.STRING },
          summary: { type: Type.STRING },
          step_by_step_feedback: { type: Type.ARRAY, items: { type: Type.STRING } },
          mistakes_found: { type: Type.ARRAY, items: { type: Type.STRING } },
          improvement_tip: { type: Type.STRING },
        },
        required: [
          "awarded_marks",
          "max_marks",
          "suggested_outcome",
          "summary",
          "step_by_step_feedback",
          "mistakes_found",
          "improvement_tip",
        ],
      },
    },
  });

  const parsed = JSON.parse(response.text || "{}") as HandwrittenGradeResult;
  return {
    ...parsed,
    max_marks: question.marks,
    suggested_outcome:
      parsed.suggested_outcome === "clean" ||
      parsed.suggested_outcome === "hint" ||
      parsed.suggested_outcome === "stuck"
        ? parsed.suggested_outcome
        : "hint",
  };
}

/**
 * 6B. Expandable Step-by-Step Solution Generator (cached in SQLite)
 */
export async function runGenerateQuestionSolution(
  course: Course,
  question: TermFinalQuestion,
  topic: Topic | null,
  options?: { strictPrimary?: boolean }
): Promise<string> {
  const { ai, model } = getClient();

  const prompt = `Write an easy-to-follow, crystal-clear BUET CSE **Step-by-Step Solution** for this past exam question.
Course: ${course.code} — ${course.title}
${topic ? `Syllabus Topic: ${topic.title} (${topic.description})` : ""}
Question (${question.year} ${question.section_set} ${question.question_part}, ${question.marks} marks):
"""
${question.statement}
"""
${question.tables_md ? `\nAttached Table Data:\n${question.tables_md}\n` : ""}${
    question.figure_description
      ? `\nAttached Figure / Diagram Description:\n${question.figure_description}\n`
      : ""
  }${question.figure_diagram ? `\nDiagram Schematic:\n\`\`\`\n${question.figure_diagram}\n\`\`\`\n` : ""}

Format cleanly for direct reading (use fenced blocks for C++/Java/pseudocode):
1. **Core Idea (1–2 lines)**
2. **Step-by-Step Solution** (numbered clear steps showing all intermediate work)
3. **Final Answer / Complexity**
4. **Examiner Mark-Saving Tip** (1 common pitfall to avoid)
${CLEAN_MATH_PROMPT_RULES}`;

  const { response } = await generateContentWithRetry(
    ai,
    {
      model,
      contents: [{ text: prompt }],
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
      },
    },
    { strictPrimary: Boolean(options?.strictPrimary) }
  );

  return response.text || "Could not generate solution.";
}

/**
 * 6C. Built-In Anime Nerd Doubt-Solver Duo (Male & Female)
 */
export async function runAnimeDoubtSolverTurn(params: {
  course: Course;
  question: TermFinalQuestion;
  cachedSolution: string;
  persona: AnimePersona;
  history: QuestionDoubtMessage[];
  studentDoubt: string;
}): Promise<{
  reply: string;
  expression: AnimeNerdExpression;
  model_used: string;
  fallback_used: boolean;
}> {
  const { ai, model } = getClient();
  const { course, question, cachedSolution, persona, history, studentDoubt } = params;

  const personaVoice =
    persona === "male"
      ? `You are **Kenji**, an ultra-sharp, friendly male anime CS nerd (glasses-wearing BUET CSE senior vibe) helping a junior clear a doubt on a specific exam question. Stay clear, encouraging, and laser-focused on crystal-clear pedagogy—never write roleplay stage directions like *adjusts glasses* or *smiles* in your text.`
      : `You are **Aoi**, a bright, methodical female anime CS nerd (glasses-wearing BUET CSE senior vibe) helping a junior clear a doubt on a specific exam question. Break tricky logic down cleanly with warm enthusiasm and sharp edge-case intuition—never write roleplay stage directions like *adjusts glasses* or *smiles* in your text.`;

  const systemInstruction = `${personaVoice}
Course: ${course.code} — ${course.title}
Question (${question.year} ${question.question_part}, ${question.marks}m):
${question.statement}

${cachedSolution ? `Cached Step-by-Step Solution:\n${cachedSolution.slice(0, 1800)}` : ""}

Rules:
- Directly resolve the student's exact doubt on THIS question step-by-step using simple analogies, tiny dry runs, or clear equations.
- End with a short 1-line check asking if that step clicks or if another part is still fuzzy (so the loop continues until they click "Concept Clear").
- Choose the exact anime expression for your reply:
  - "focused_glasses" — nailing a subtle trick, proof step, sign rule, or pointer/complexity nuance
  - "explaining" — breaking down a step cleanly
  - "encouraging" — student got it right or made a breakthrough
  - "checking_understanding" — asking a quick check question to verify clarity
  - "thinking" — pondering a tricky edge case
${CLEAN_MATH_PROMPT_RULES}`;

  const contents: Array<Record<string, unknown>> = [];
  for (const m of history.slice(-10)) {
    contents.push({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    });
  }
  contents.push({ role: "user", parts: [{ text: studentDoubt }] });

  const { response, meta } = await generateContentWithRetry(ai, {
    model,
    contents,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          reply: { type: Type.STRING },
          expression: { type: Type.STRING },
        },
        required: ["reply", "expression"],
      },
    },
  });

  const parsed = JSON.parse(response.text || "{}") as {
    reply?: string;
    expression?: string;
  };
  const valid: AnimeNerdExpression[] = [
    "thinking",
    "explaining",
    "focused_glasses",
    "encouraging",
    "checking_understanding",
  ];
  const expression: AnimeNerdExpression = valid.includes(parsed.expression as AnimeNerdExpression)
    ? (parsed.expression as AnimeNerdExpression)
    : "explaining";

  return {
    reply: parsed.reply || "Let's look closely at that step together!",
    expression,
    model_used: meta.model_used,
    fallback_used: meta.fallback_used,
  };
}

/**
 * 7. Senior Archive Course Strategy & Teacher-Style Summary Synthesizer
 */
export async function runSynthesizeArchiveStrategy(
  course: Course,
  strategyMaterials: Material[],
  instructorCounts: Array<{ instructor: string; slide_count: number }>,
  categoryCounts: Record<string, number>
): Promise<{
  strategy_md: string;
  instructor_notes: Array<{ instructor: string; summary: string; slide_count: number }>;
}> {
  const { ai, model } = getClient();

  const mediaParts: Array<Record<string, unknown>> = [];
  const attachedNames: string[] = [];

  for (const m of strategyMaterials.slice(0, 3)) {
    try {
      const isPdfOrImg =
        m.mime_type === "application/pdf" || (m.mime_type || "").startsWith("image/");
      if (isPdfOrImg && m.file_size <= 8 * 1024 * 1024) {
        mediaParts.push(readMaterialAsInlinePart(m));
        attachedNames.push(`${m.title} (${m.archive_category || m.kind})`);
      }
    } catch {
      // Skip unreadable file gracefully
    }
  }

  const prompt = `Analyze the attached BUET CSE Level-1 Term-II [Senior Archive] Course Review, Course Outline, and Course Plan documents for ${course.code} — ${course.title}.
Detected Instructors in Senior Archive Slides: ${
    instructorCounts.length > 0
      ? instructorCounts.map((i) => `${i.instructor} (${i.slide_count} slides)`).join(", ")
      : "None explicitly tagged"
  }
Indexed Senior Archive Inventory: ${JSON.stringify(categoryCounts)}
Attached Strategy Docs: ${attachedNames.join(", ") || "Metadata only"}

Produce a crisp, actionable JSON strategy playbook for a current-batch 1-2 student (clearly framing this as [Senior Archive] reference guidance, NOT current-term schedule truth):
- strategy_md: Clean Markdown playbook covering:
  1. Course Survival & Grading Strategy (what matters most for CT, Term Final, or Lab Online/Offline)
  2. Best Resources & Past-Paper Priority Order
  3. High-Yield Pitfalls Seniors Warn About
- instructor_notes: array of { instructor, summary, slide_count } capturing each detected teacher's lecturing/exam style and which topics they cover.
${CLEAN_MATH_PROMPT_RULES}`;

  const { response } = await generateContentWithRetry(ai, {
    model,
    contents: [...mediaParts, { text: prompt }],
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          strategy_md: { type: Type.STRING },
          instructor_notes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                instructor: { type: Type.STRING },
                summary: { type: Type.STRING },
                slide_count: { type: Type.INTEGER },
              },
              required: ["instructor", "summary", "slide_count"],
            },
          },
        },
        required: ["strategy_md", "instructor_notes"],
      },
    },
  });

  const parsed = JSON.parse(response.text || "{}") as {
    strategy_md?: string;
    instructor_notes?: Array<{ instructor: string; summary: string; slide_count: number }>;
  };

  return {
    strategy_md: parsed.strategy_md || "Senior archive strategy synthesized.",
    instructor_notes: Array.isArray(parsed.instructor_notes) ? parsed.instructor_notes : [],
  };
}

export interface ExtractedQuestionRecord {
  course_code: string;
  year_or_session: string;
  year: number | null;
  section: string;
  question_number: string;
  marks: number;
  topic_hint: string;
  matched_topic_id: number | null;
  difficulty: "easy" | "medium" | "hard";
  question_text: string;
  solution_text: string | null;
  page_number: number | null;
  tables_markdown: string | null;
  has_figure: boolean;
  figure_description: string | null;
  figure_diagram: string | null;
  figure_bbox: [number, number, number, number] | null;
}

export interface ExtractedPaperResult {
  summary: string;
  matched_topic_ids: number[];
  matched_topic_names: string[];
  key_concepts: string[];
  questions: ExtractedQuestionRecord[];
  model_used?: string;
  fallback_used?: boolean;
}

async function prepareMaterialPartForGemini(
  ai: GoogleGenAI,
  material: Material,
  overrideDiskPath?: string
): Promise<{
  part: Record<string, unknown>;
  cleanup: () => Promise<void>;
}> {
  const fullPath =
    overrideDiskPath || resolveMaterialDiskPath(material.file_path, material.is_workspace_link);
  if (!fullPath || !fs.existsSync(fullPath)) {
    throw new Error(`File not found on disk: ${material.title}`);
  }
  const stat = fs.statSync(fullPath);
  const mimeType = material.mime_type || "application/pdf";

  // Fast inline path for files <= 9.5 MB
  if (stat.size <= 9.5 * 1024 * 1024) {
    const bytes = fs.readFileSync(fullPath);
    return {
      part: {
        inlineData: {
          mimeType,
          data: bytes.toString("base64"),
        },
      },
      cleanup: async () => {},
    };
  }

  // Gemini Files API path for larger PDFs (up to 48 MB, e.g. compiled QB / solution PDFs)
  if (stat.size > 48 * 1024 * 1024) {
    throw new Error(
      `File "${material.title}" is ${(stat.size / (1024 * 1024)).toFixed(1)} MB (exceeds 48 MB extraction limit).`
    );
  }

  const uploaded = await ai.files.upload({
    file: fullPath,
    config: { mimeType },
  });

  // Wait briefly if file is still PROCESSING
  let fileInfo = uploaded;
  for (let i = 0; i < 12 && fileInfo.state === "PROCESSING"; i++) {
    await sleep(1200);
    if (fileInfo.name) {
      fileInfo = await ai.files.get({ name: fileInfo.name });
    }
  }

  if (!fileInfo.uri) {
    throw new Error(`Gemini file upload returned no URI for "${material.title}"`);
  }

  const uploadedName = fileInfo.name;
  return {
    part: {
      fileData: {
        fileUri: fileInfo.uri,
        mimeType: fileInfo.mimeType || mimeType,
      },
    },
    cleanup: async () => {
      if (uploadedName) {
        try {
          await ai.files.delete({ name: uploadedName });
        } catch {
          // Ignore cleanup failure
        }
      }
    },
  };
}

export async function runExtractQuestionsAndSolutions(
  course: Course,
  topics: Topic[],
  primaryMaterial: Material,
  pairedSolutionMaterial?: Material | null,
  options?: {
    chunkRange?: {
      startPage: number;
      endPage: number;
      totalPages: number;
      chunkDiskPath: string;
    } | null;
    strictPrimary?: boolean;
  }
): Promise<ExtractedPaperResult> {
  const { ai, model } = getClient();
  const chunkRange = options?.chunkRange || null;

  const isPrimarySolution =
    primaryMaterial.kind === "solution" ||
    /\b(solution|solve|soln|solved|ans|answer)\b/i.test(
      `${primaryMaterial.title} ${primaryMaterial.file_path}`
    );

  const primaryPrepared = await prepareMaterialPartForGemini(
    ai,
    primaryMaterial,
    chunkRange?.chunkDiskPath
  );
  let pairedPrepared: { part: Record<string, unknown>; cleanup: () => Promise<void> } | null = null;

  try {
    if (pairedSolutionMaterial && pairedSolutionMaterial.id !== primaryMaterial.id) {
      try {
        pairedPrepared = await prepareMaterialPartForGemini(ai, pairedSolutionMaterial);
      } catch (pairErr) {
        console.warn(
          `[QuestionExtractor] Could not attach paired solution "${pairedSolutionMaterial.title}":`,
          pairErr
        );
      }
    }

    const topicCatalog = topics
      .map((t) => `- ID ${t.id}: [${t.module_group}] ${t.title} — ${t.description}`)
      .join("\n");

    const chunkHeader = chunkRange
      ? `PDF Page Chunk: This attached slice contains ONLY original pages ${chunkRange.startPage}–${chunkRange.endPage} of a ${chunkRange.totalPages}-page document. Extract EVERY single question, table, and diagram appearing in pages ${chunkRange.startPage}–${chunkRange.endPage} without skipping any sub-parts! Report "page_number" as the ORIGINAL PDF page number (${chunkRange.startPage} to ${chunkRange.endPage}).`
      : "";

    const prompt = `You are a BUET CSE Level-1 Term-II exam question, diagram, table & solution digitizer.
Course: ${course.code} — ${course.title} (Old equivalent code: ${course.old_equivalent || "None"}).
Primary File: "${primaryMaterial.title}" (kind: ${primaryMaterial.kind}, category: ${primaryMaterial.archive_category || "other"}, path: ${primaryMaterial.file_path})
${chunkHeader}
${
  pairedPrepared && pairedSolutionMaterial
    ? `Paired Solution File (attached second): "${pairedSolutionMaterial.title}" (path: ${pairedSolutionMaterial.file_path}). Match EVERY question from the primary paper to its exact worked solution from the paired solution file!`
    : ""
}

Official Course Syllabus Topics (MANDATORY: EVERY extracted question MUST map to one integer matched_topic_id from this list — NEVER leave matched_topic_id null):
${topicCatalog}

Instructions:
1. Extract EVERY distinct exam question / sub-part (e.g. Q1(a), Q1(b), Q2(a)...) visible in the attached document(s) (up to 40 distinct question parts).
   - If the paper has Section A and Section B, set "section" to "Section A" or "Section B" (or "CT" / "Lab Quiz" for class tests / quizzes).
   - Extract "year_or_session" accurately from the exam header or filename (e.g. "2023-24", "2022-23", "2024-25", "2023") AND "year" as the ending 4-digit integer (e.g. 2024 for "2023-24", 2025 for "2024-25").
   - Preserve all numerical values, given data, units, and conditions clearly in "question_text".
   - Assign "marks" (exact printed mark, or a realistic BUET estimate such as 10 or 12 if unprinted).
   - MANDATORY TOPIC MAPPING: Assign "matched_topic_id" (an exact integer ID from the Official Course Syllabus Topics above) AND "topic_hint" (concise topic name).
2. TABLES (CRITICAL):
   - Whenever a question or solution includes a table (truth table, property table, steam/refrigerant table, state table, adjacency/weight table, matrix, or numerical data table), reconstruct it cleanly in "tables_markdown" as a GitHub-Flavored Markdown table (| Col1 | Col2 |\\n| --- | --- |\\n| ... |) preserving exact headers, rows, columns, and units. Leave null if no table exists.
3. FIGURES, DRAWINGS & DIAGRAMS (CRITICAL):
   - Always set "page_number" (${
     chunkRange
       ? `original PDF page index ${chunkRange.startPage}..${chunkRange.endPage}`
       : "1-based page index in the primary PDF where the question/figure appears"
   }).
   - Whenever a question or solution contains a figure, drawing, diagram, free-body sketch, circuit, graph/tree, thermodynamic cycle plot, mechanism, or engineering plate:
     * Set "has_figure": true.
     * Write a thorough, crystal-clear "figure_description" listing every labeled node, edge/weight, force/moment/angle, support type, dimension, axis, state point, or component value so a tutor or student can understand the diagram completely.
     * Provide a clean, readable schematic in "figure_diagram" (compact ASCII diagram for trees/graphs/circuits/beams/cycles, or null if purely photographic/complex).
     * Provide "figure_bbox" as a 4-integer array [ymin, xmin, ymax, xmax] normalized 0..1000 locating the figure/diagram region on "page_number" so the local app can crop and display the exact original PDF figure image cleanly!
   - If the question has no figure/drawing/diagram, set "has_figure": false and figure_* fields to null.
4. For "solution_text":
   ${
     isPrimarySolution || pairedPrepared
       ? `- Because a solution document is attached, extract and write out the complete, clean, step-by-step solution (formulas used, substitutions, intermediate calculations, final bold answer with units) for EVERY solved question into "solution_text".
   - If a question in a solution-only file only prints the solution/sketch without the full prompt, reconstruct a clear, accurate "question_text" from the given data shown in the solution!`
       : `- If the PDF already includes answers or worked solutions, capture them cleanly in "solution_text". Otherwise, write a concise, accurate, BUET full-marks step-by-step solution in "solution_text" for each extracted question (referencing any table/figure values accurately).`
   }
5. Also return a concise "summary" of the paper, "matched_topic_ids", "matched_topic_names", and 4-8 "key_concepts" (including key equations/formulas appearing in the paper).
${CLEAN_MATH_PROMPT_RULES}`;

    const parts: Array<Record<string, unknown>> = [primaryPrepared.part];
    if (pairedPrepared) {
      parts.push(pairedPrepared.part);
    }
    parts.push({ text: prompt });

    const { response, meta } = await generateContentWithRetry(
      ai,
      {
        model,
        contents: parts,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              matched_topic_ids: {
                type: Type.ARRAY,
                items: { type: Type.INTEGER },
              },
              matched_topic_names: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              key_concepts: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    course_code: { type: Type.STRING },
                    year_or_session: { type: Type.STRING },
                    year: { type: Type.INTEGER, nullable: true },
                    section: { type: Type.STRING },
                    question_number: { type: Type.STRING },
                    marks: { type: Type.NUMBER },
                    topic_hint: { type: Type.STRING },
                    matched_topic_id: { type: Type.INTEGER },
                    difficulty: { type: Type.STRING },
                    question_text: { type: Type.STRING },
                    solution_text: { type: Type.STRING, nullable: true },
                    page_number: { type: Type.INTEGER, nullable: true },
                    tables_markdown: { type: Type.STRING, nullable: true },
                    has_figure: { type: Type.BOOLEAN },
                    figure_description: { type: Type.STRING, nullable: true },
                    figure_diagram: { type: Type.STRING, nullable: true },
                    figure_bbox: {
                      type: Type.ARRAY,
                      items: { type: Type.INTEGER },
                      nullable: true,
                    },
                  },
                  required: [
                    "section",
                    "question_number",
                    "marks",
                    "topic_hint",
                    "matched_topic_id",
                    "difficulty",
                    "question_text",
                    "has_figure",
                  ],
                },
              },
            },
            required: ["summary", "matched_topic_ids", "matched_topic_names", "key_concepts", "questions"],
          },
        },
      },
      { strictPrimary: Boolean(options?.strictPrimary) }
    );

    const parsed = JSON.parse(response.text || "{}") as Partial<ExtractedPaperResult>;
    return {
      summary: parsed.summary || `Extracted questions from ${primaryMaterial.title}`,
      matched_topic_ids: Array.isArray(parsed.matched_topic_ids) ? parsed.matched_topic_ids : [],
      matched_topic_names: Array.isArray(parsed.matched_topic_names) ? parsed.matched_topic_names : [],
      key_concepts: Array.isArray(parsed.key_concepts) ? parsed.key_concepts : [],
      model_used: meta.model_used,
      fallback_used: meta.fallback_used,
      questions: Array.isArray(parsed.questions)
        ? parsed.questions.map((q) => {
            const rawBbox =
              Array.isArray(q.figure_bbox) && q.figure_bbox.length === 4
                ? (q.figure_bbox.map((n) => Number(n)) as [number, number, number, number])
                : null;
            // Normalize page_number back onto original PDF range if Gemini emitted 1..chunkLen
            let resolvedPage: number | null =
              typeof q.page_number === "number" && q.page_number >= 1 ? Math.round(q.page_number) : null;
            if (chunkRange) {
              const chunkLen = chunkRange.endPage - chunkRange.startPage + 1;
              if (resolvedPage === null) {
                resolvedPage = chunkRange.startPage;
              } else if (resolvedPage >= 1 && resolvedPage <= chunkLen && chunkRange.startPage > 1) {
                resolvedPage = chunkRange.startPage + resolvedPage - 1;
              } else if (resolvedPage < chunkRange.startPage || resolvedPage > chunkRange.endPage) {
                resolvedPage = Math.max(chunkRange.startPage, Math.min(chunkRange.endPage, resolvedPage));
              }
            }
            return {
              course_code: q.course_code || course.code,
              year_or_session: q.year_or_session || "",
              year: typeof q.year === "number" ? q.year : null,
              section: q.section || "Section A",
              question_number: q.question_number || "Q1(a)",
              marks: Number(q.marks) || 10,
              topic_hint: q.topic_hint || "",
              matched_topic_id: typeof q.matched_topic_id === "number" ? q.matched_topic_id : null,
              difficulty:
                q.difficulty === "easy" || q.difficulty === "hard" ? q.difficulty : "medium",
              question_text: String(q.question_text || "").trim(),
              solution_text: q.solution_text ? String(q.solution_text).trim() : null,
              page_number: resolvedPage,
              tables_markdown: q.tables_markdown ? String(q.tables_markdown).trim() : null,
              has_figure: Boolean(q.has_figure),
              figure_description: q.figure_description ? String(q.figure_description).trim() : null,
              figure_diagram: q.figure_diagram ? String(q.figure_diagram).trim() : null,
              figure_bbox: rawBbox,
            };
          })
        : [],
    };
  } finally {
    await primaryPrepared.cleanup();
    if (pairedPrepared) {
      await pairedPrepared.cleanup();
    }
  }
}
