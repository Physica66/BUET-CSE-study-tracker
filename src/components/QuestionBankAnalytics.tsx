"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  Archive,
  BarChart3,
  BookOpenCheck,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  Layers,
  ListOrdered,
  Loader2,
  MessageCircleQuestion,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  Sparkles,
  Square,
  Trash2,
} from "lucide-react";
import { QuestionDoubtSolver } from "./QuestionDoubtSolver";
import { QuestionVisualsBlock } from "./QuestionVisualsBlock";
import { RichMathContent } from "./RichMathContent";
import { formatClientApiError } from "@/lib/gemini-errors";
import { groupQuestionsByTopic, sortQuestionsSerially } from "@/lib/question-sorting";
import type {
  ConfidenceLevel,
  Course,
  HandwrittenGradeResult,
  Material,
  QuestionDifficulty,
  QuestionEvalType,
  QuestionSolveLog,
  QuestionStatus,
  SolveOutcome,
  SourceScope,
  TermFinalQuestion,
  TopicAnalytics,
} from "@/lib/types";

interface YearTrend {
  year: number;
  question_count: number;
  solved_count: number;
  total_marks: number;
  solved_marks: number;
  top_topic: string;
}

interface QuestionBankAnalyticsProps {
  course: Course;
  topics: TopicAnalytics[];
  questions: TermFinalQuestion[];
  materials?: Material[];
  yearTrends: YearTrend[];
  solveLogs?: QuestionSolveLog[];
  includeSeniorArchiveInAi?: boolean;
  onToggleSeniorInAi?: (next: boolean) => void;
  geminiConfigured?: boolean;
  initialTopicFilter: number | null;
  initialSerialMode?: boolean;
  onRefresh: () => void;
  onOpenSettings?: () => void;
}

const STATUS_STYLE: Record<QuestionStatus, { label: string; cls: string }> = {
  unsolved: { label: "Unsolved", cls: "bg-slate-100 text-slate-700 border-slate-200" },
  resolve_before_exam: {
    label: "Re-solve Before Exam",
    cls: "bg-amber-50 text-amber-800 border-amber-200",
  },
  solved: { label: "Solved", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" },
};

const CONFIDENCE_OPTIONS: Array<{ id: ConfidenceLevel; label: string }> = [
  { id: "guessing", label: "Guessing" },
  { id: "unsure", label: "Unsure" },
  { id: "confident", label: "Confident" },
];

export function QuestionBankAnalytics({
  course,
  topics,
  questions,
  materials = [],
  yearTrends,
  solveLogs = [],
  includeSeniorArchiveInAi = false,
  onToggleSeniorInAi,
  geminiConfigured = false,
  initialTopicFilter,
  initialSerialMode = false,
  onRefresh,
  onOpenSettings,
}: QuestionBankAnalyticsProps) {
  const [topicFilter, setTopicFilter] = useState<string>(
    initialTopicFilter ? String(initialTopicFilter) : "all"
  );
  const [statusFilter, setStatusFilter] = useState<"all" | QuestionStatus>("all");
  const [yearFilter, setYearFilter] = useState<string>("all");
  const [scopeFilter, setScopeFilter] = useState<"all" | SourceScope>("all");
  const [evalTypeFilter, setEvalTypeFilter] = useState<"all" | QuestionEvalType>("all");
  const [solveMode, setSolveMode] = useState<"list" | "serial">(
    initialSerialMode ? "serial" : "list"
  );
  const [serialIdx, setSerialIdx] = useState(0);
  const [showAdd, setShowAdd] = useState(false);
  const [expandedQ, setExpandedQ] = useState<number | null>(null);
  const [solDraft, setSolDraft] = useState<Record<number, string>>({});

  // Handwritten grading state per question
  const [openGradeQ, setOpenGradeQ] = useState<number | null>(null);
  const [gradeFiles, setGradeFiles] = useState<Record<number, File[]>>({});
  const [gradeConfidence, setGradeConfidence] = useState<Record<number, ConfidenceLevel>>({});
  const [gradingQ, setGradingQ] = useState<number | null>(null);
  const [gradeError, setGradeError] = useState<Record<number, string>>({});
  const [gradeResult, setGradeResult] = useState<
    Record<
      number,
      {
        grade: HandwrittenGradeResult;
        saved_paths: string[];
        confidence: ConfidenceLevel;
        model_used?: string;
        fallback_used?: boolean;
      }
    >
  >({});
  const [loggingAttemptQ, setLoggingAttemptQ] = useState<number | null>(null);
  const [loggedToast, setLoggedToast] = useState<Record<number, string>>({});

  // Expandable Step-by-Step Solution state (collapsed by default)
  const [openSolutionIds, setOpenSolutionIds] = useState<Set<number>>(new Set());
  const [cachedSolutions, setCachedSolutions] = useState<Record<number, string>>({});
  const [solutionModelMeta, setSolutionModelMeta] = useState<
    Record<number, { model: string; fallback: boolean }>
  >({});
  const [loadingSolQ, setLoadingSolQ] = useState<number | null>(null);
  const [solError, setSolError] = useState<Record<number, string>>({});

  // Expandable Anime Nerd Doubt-Solver state
  const [openDoubtIds, setOpenDoubtIds] = useState<Set<number>>(new Set());

  // Dedicated Sequential Chunked Question & Solution Extraction state + Coalesced High-Demand Banner
  type ExtractionChunkStep = {
    materialId: number;
    title: string;
    startPage: number;
    endPage: number;
    chunkIndex: number;
    totalChunks: number;
    totalPages: number;
    isFinalChunk: boolean;
    strictPrimary?: boolean;
  };
  const [extractingQA, setExtractingQA] = useState(false);
  const [extractingMaterialId, setExtractingMaterialId] = useState<number | null>(null);
  const [extractProgress, setExtractProgress] = useState<{
    current: number;
    total: number;
    currentTitle: string;
    chunkLabel?: string;
  } | null>(null);
  const [extractSummary, setExtractSummary] = useState<string | null>(null);
  const [highDemandBanner, setHighDemandBanner] = useState<{
    message: string;
    affectedCount: number;
    remainingSteps: ExtractionChunkStep[];
  } | null>(null);
  const [extractDetails, setExtractDetails] = useState<
    Array<{
      key: string;
      materialId: number;
      title: string;
      chunkLabel?: string | null;
      sourceScope: string;
      pairedSolutionTitle?: string | null;
      questionsAdded: number;
      solutionsPaired: number;
      figuresRendered?: number;
      tablesExtracted?: number;
      modelUsed?: string;
      usedFallback?: boolean;
      fallbackUsed?: boolean;
      status: string;
      error?: string;
    }>
  >([]);
  const extractCancelRef = useRef(false);

  // Collapsible Topic-Wise Sections state (expanded by default)
  const [collapsedTopicIds, setCollapsedTopicIds] = useState<Set<number>>(new Set());

  // New question form
  const [qTopicId, setQTopicId] = useState<string>("");
  const [qYear, setQYear] = useState<string>("2023");
  const [qSourceCode, setQSourceCode] = useState<string>(course.code);
  const [qSection, setQSection] = useState<string>("Section A");
  const [qPart, setQPart] = useState<string>("Q1(a)");
  const [qMarks, setQMarks] = useState<string>("12");
  const [qDifficulty, setQDifficulty] = useState<QuestionDifficulty>("medium");
  const [qStatement, setQStatement] = useState<string>("");

  const years = useMemo(
    () => Array.from(new Set(questions.map((q) => q.year))).sort((a, b) => b - a),
    [questions]
  );

  const calibrationTraps = useMemo(
    () => solveLogs.filter((l) => l.confidence === "confident" && l.outcome !== "clean"),
    [solveLogs]
  );

  const scopeCounts = useMemo(() => {
    let senior = 0;
    let current = 0;
    for (const q of questions) {
      if (q.source_scope === "senior_archive") senior++;
      else current++;
    }
    return { all: questions.length, senior, current };
  }, [questions]);

  // Analytics scope set: respects Source Scope + Eval Type (defaults to All Sources so extracted senior questions show immediately)
  const analyticsQuestions = useMemo(() => {
    return questions.filter((q) => {
      const scope: SourceScope =
        q.source_scope === "senior_archive" ? "senior_archive" : "current_batch";
      if (scopeFilter !== "all" && scope !== scopeFilter) return false;
      if (evalTypeFilter !== "all" && (q.eval_type || "term_final") !== evalTypeFilter) {
        return false;
      }
      return true;
    });
  }, [questions, scopeFilter, evalTypeFilter]);

  const filteredQuestions = useMemo(() => {
    const list = analyticsQuestions.filter((q) => {
      if (topicFilter !== "all" && String(q.topic_id) !== topicFilter) return false;
      if (statusFilter !== "all" && q.status !== statusFilter) return false;
      if (yearFilter !== "all" && String(q.year) !== yearFilter) return false;
      return true;
    });

    // Deterministic serial order: Year ascending -> Section (A before B) -> Question Number (Q1, Q2...) -> Sub-part ((a), (b)...)
    return sortQuestionsSerially(list);
  }, [analyticsQuestions, topicFilter, statusFilter, yearFilter]);

  const seniorExamAssets = useMemo(() => {
    const seniorMats = materials.filter((m) => m.source_scope === "senior_archive");
    const unextractedCount = materials.filter(
      (m) =>
        (m.archive_category === "tf_questions" ||
          m.archive_category === "ct_questions" ||
          m.archive_category === "quiz" ||
          m.kind === "question_paper" ||
          m.kind === "solution") &&
        (!m.ai_summary || !m.ai_summary.startsWith("[Q&A Extracted]")) &&
        (m.mime_type === "application/pdf" || m.mime_type.startsWith("image/"))
    ).length;
    return {
      tf: seniorMats.filter((m) => m.archive_category === "tf_questions"),
      ct: seniorMats.filter((m) => m.archive_category === "ct_questions"),
      quiz: seniorMats.filter((m) => m.archive_category === "quiz"),
      offlines: seniorMats.filter((m) => m.archive_category === "offlines"),
      onlines: seniorMats.filter((m) => m.archive_category === "onlines"),
      practice: seniorMats.filter((m) => m.archive_category === "practice_problems"),
      total: seniorMats.length,
      unextractedCount,
    };
  }, [materials]);

  const safeSerialIdx =
    filteredQuestions.length > 0 ? Math.min(serialIdx, filteredQuestions.length - 1) : 0;
  const displayedQuestions =
    solveMode === "serial" && filteredQuestions.length > 0
      ? [filteredQuestions[safeSerialIdx]]
      : filteredQuestions;

  // Dynamically recompute per-topic metrics from analyticsQuestions so senior/current scope updates charts & heatmap live
  const scopedTopics = useMemo(() => {
    return topics.map((t) => {
      const tQs = analyticsQuestions.filter((q) => q.topic_id === t.id);
      const tSolved = tQs.filter((q) => q.status === "solved").length;
      const tResolve = tQs.filter((q) => q.status === "resolve_before_exam").length;
      const tMarks = tQs.reduce((s, q) => s + Number(q.marks || 0), 0);
      const tUnsolvedMarks = tQs
        .filter((q) => q.status !== "solved")
        .reduce((s, q) => s + Number(q.marks || 0), 0);
      const tSolvedMarks = Math.max(0, tMarks - tUnsolvedMarks);
      const tYears = Array.from(new Set(tQs.map((q) => q.year))).sort((a, b) => b - a);
      const tRate = tQs.length > 0 ? Math.round((tSolved / tQs.length) * 100) : 0;
      const stagesDone =
        t.stage_slide_reviewed +
        t.stage_note_added +
        t.stage_qbank_solved +
        t.stage_revision_ready;
      const tPriority = Math.round(
        tUnsolvedMarks * 2 + tMarks * (1 - tRate / 100) + (4 - stagesDone) * 3 + tResolve * 4
      );
      return {
        ...t,
        question_count: tQs.length,
        solved_count: tSolved,
        resolve_count: tResolve,
        total_marks: tMarks,
        solved_marks: tSolvedMarks,
        unsolved_marks: tUnsolvedMarks,
        years_appeared: tYears,
        solve_rate: tRate,
        priority_score: tPriority,
      };
    });
  }, [topics, analyticsQuestions]);

  const scopedYearTrends = useMemo(() => {
    if (scopeFilter === "all" && evalTypeFilter === "all" && yearTrends.length > 0) {
      return yearTrends;
    }
    const yrSet = Array.from(new Set(analyticsQuestions.map((q) => q.year))).sort((a, b) => a - b);
    return yrSet.map((yr) => {
      const yQs = analyticsQuestions.filter((q) => q.year === yr);
      const marksByTopic = new Map<string, number>();
      for (const q of yQs) {
        const label = q.topic_title || "Unmapped";
        marksByTopic.set(label, (marksByTopic.get(label) || 0) + Number(q.marks || 0));
      }
      let topTopic = "General";
      let topMarks = -1;
      for (const [label, m] of marksByTopic.entries()) {
        if (m > topMarks) {
          topMarks = m;
          topTopic = label;
        }
      }
      return {
        year: yr,
        question_count: yQs.length,
        solved_count: yQs.filter((q) => q.status === "solved").length,
        total_marks: yQs.reduce((s, q) => s + Number(q.marks || 0), 0),
        solved_marks: yQs
          .filter((q) => q.status === "solved")
          .reduce((s, q) => s + Number(q.marks || 0), 0),
        top_topic: topTopic,
      };
    });
  }, [analyticsQuestions, scopeFilter, evalTypeFilter, yearTrends]);

  const chartData = useMemo(() => {
    return scopedTopics
      .filter((t) => t.question_count > 0)
      .sort((a, b) => b.total_marks - a.total_marks)
      .slice(0, 10)
      .map((t) => ({
        name: t.title.length > 20 ? t.title.slice(0, 18) + "…" : t.title,
        fullName: t.title,
        totalMarks: t.total_marks,
        solvedMarks: t.solved_marks,
        unsolvedMarks: t.unsolved_marks,
        solveRate: t.solve_rate,
      }));
  }, [scopedTopics]);

  const rankedTopics = useMemo(() => {
    return [...scopedTopics]
      .filter((t) => t.question_count > 0)
      .sort((a, b) => b.priority_score - a.priority_score);
  }, [scopedTopics]);

  const topicQuestionGroups = useMemo(
    () => groupQuestionsByTopic(filteredQuestions, scopedTopics),
    [filteredQuestions, scopedTopics]
  );

  function toggleTopicCollapse(tid: number) {
    setCollapsedTopicIds((prev) => {
      const next = new Set(prev);
      if (next.has(tid)) next.delete(tid);
      else next.add(tid);
      return next;
    });
  }

  async function handleExtractQuestions(
    materialId?: number,
    options?: { retrySteps?: ExtractionChunkStep[]; strictPrimary?: boolean }
  ) {
    if (!geminiConfigured) {
      onOpenSettings?.();
      return;
    }
    extractCancelRef.current = false;
    setExtractingQA(true);
    setExtractingMaterialId(materialId ?? null);
    setExtractSummary(null);
    setHighDemandBanner(null);
    setExtractDetails([]);

    const sleepClient = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const strictPrimary = Boolean(options?.strictPrimary);

    try {
      // Build a strict sequential chunk-by-chunk queue (never fires PDFs or chunks concurrently!)
      let steps: ExtractionChunkStep[] = [];
      if (options?.retrySteps && options.retrySteps.length > 0) {
        steps = options.retrySteps;
      } else {
        const qs = materialId
          ? `materialId=${materialId}&includeSenior=true`
          : `limit=3&includeSenior=true`;
        const qRes = await fetch(`/api/courses/${course.id}/extract-questions?${qs}`, {
          cache: "no-store",
        });
        const qData = await qRes.json().catch(() => ({}));
        if (!qRes.ok) {
          throw new Error(qData?.error || "Could not load extraction queue");
        }
        const queuedFiles = (Array.isArray(qData.queue) ? qData.queue : []) as Array<{
          id: number;
          title: string;
          chunks?: Array<{
            chunkIndex: number;
            totalChunks: number;
            startPage: number;
            endPage: number;
            totalPages: number;
          }>;
        }>;

        for (const f of queuedFiles) {
          const chunks =
            Array.isArray(f.chunks) && f.chunks.length > 0
              ? f.chunks
              : [{ chunkIndex: 1, totalChunks: 1, startPage: 1, endPage: 1, totalPages: 1 }];
          for (let ci = 0; ci < chunks.length; ci++) {
            const c = chunks[ci];
            steps.push({
              materialId: f.id,
              title: f.title,
              startPage: c.startPage,
              endPage: c.endPage,
              chunkIndex: c.chunkIndex,
              totalChunks: c.totalChunks,
              totalPages: c.totalPages,
              isFinalChunk: ci === chunks.length - 1,
              strictPrimary,
            });
          }
        }
      }

      if (steps.length === 0) {
        setExtractSummary(
          `All eligible question & solution PDFs in ${course.code} have already been extracted.`
        );
        return;
      }

      let totalStepsDone = 0;
      let totalQs = 0;
      let totalSols = 0;
      let totalFigs = 0;
      let totalTbls = 0;
      let lastModel = "";
      let usedFallback = false;
      let highDemandCount = 0;

      for (let idx = 0; idx < steps.length; idx++) {
        if (extractCancelRef.current) break;

        const step = steps[idx];
        const chunkText =
          step.totalChunks > 1
            ? `Chunk ${step.chunkIndex}/${step.totalChunks} (Pages ${step.startPage}–${step.endPage}/${step.totalPages})`
            : undefined;

        setExtractingMaterialId(step.materialId);
        setExtractProgress({
          current: idx + 1,
          total: steps.length,
          currentTitle: step.title,
          chunkLabel: chunkText,
        });

        // Calm pacing pause between sequential chunks/PDFs
        if (idx > 0) {
          await sleepClient(1650);
          if (extractCancelRef.current) break;
        }

        try {
          const res = await fetch(`/api/courses/${course.id}/extract-questions`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              materialId: step.materialId,
              maxFiles: 1,
              includeSenior: true,
              forceReextract: Boolean(materialId || step.strictPrimary),
              strictPrimary: Boolean(step.strictPrimary),
              startPage: step.totalChunks > 1 ? step.startPage : undefined,
              endPage: step.totalChunks > 1 ? step.endPage : undefined,
              isFinalChunk: step.isFinalChunk,
            }),
          });
          const data = await res.json().catch(() => ({}));
          const detail = Array.isArray(data.details) ? data.details[0] : null;
          const isHD =
            Boolean(data.isHighDemand) ||
            res.status === 503 ||
            res.status === 429 ||
            /high demand|rate limit|temporarily unavailable/i.test(
              String(data?.error || detail?.error || "")
            );

          if (!res.ok || (detail && detail.status === "error")) {
            if (isHD) {
              highDemandCount += 1;
              const remainingSteps = steps.slice(idx);
              setHighDemandBanner({
                message: step.strictPrimary
                  ? "gemini-4-hydrogen is experiencing high demand right now. Completed chunks were saved cleanly — retry when capacity frees up or adjust fallback in Settings."
                  : "Gemini is experiencing high demand right now. All completed chunks were saved cleanly — pause a moment to retry remaining chunks or switch models in Settings.",
                affectedCount: remainingSteps.length,
                remainingSteps,
              });
              break;
            }
            setExtractDetails((prev) => [
              ...prev,
              {
                key: `${step.materialId}-${step.chunkIndex}-${Date.now()}`,
                materialId: step.materialId,
                title: step.title,
                chunkLabel: chunkText || null,
                sourceScope: "senior_archive",
                questionsAdded: 0,
                solutionsPaired: 0,
                status: "error",
                error: formatClientApiError(
                  data?.error || detail?.error || `HTTP ${res.status}`,
                  "Could not extract this PDF chunk."
                ),
              },
            ]);
            continue;
          }

          if (detail) {
            totalStepsDone += 1;
            totalQs += Number(detail.questionsAdded || 0);
            totalSols += Number(detail.solutionsPaired || 0);
            totalFigs += Number(detail.figuresRendered || 0);
            totalTbls += Number(detail.tablesExtracted || 0);
            if (detail.modelUsed || data.model_used) {
              lastModel = detail.modelUsed || data.model_used;
            }
            if (detail.usedFallback || detail.fallbackUsed || data.used_fallback || data.fallback_used) {
              usedFallback = true;
            }
            setExtractDetails((prev) => [
              ...prev,
              {
                ...detail,
                key: `${step.materialId}-${step.chunkIndex}-${Date.now()}`,
                chunkLabel: detail.chunkLabel || chunkText || null,
              },
            ]);
            // Immediately refresh topic-wise Q-Bank & analytics after every completed chunk!
            onRefresh();
          }
        } catch (err) {
          const msg = formatClientApiError(
            err,
            "Model is experiencing high demand right now; please retry or switch models in Settings."
          );
          if (/high demand|rate limit|unavailable/i.test(msg)) {
            highDemandCount += 1;
            const remainingSteps = steps.slice(idx);
            setHighDemandBanner({
              message:
                "Gemini is experiencing high demand right now. All completed chunks were saved cleanly — retry remaining chunks or switch models in Settings.",
              affectedCount: remainingSteps.length,
              remainingSteps,
            });
            break;
          }
          setExtractDetails((prev) => [
            ...prev,
            {
              key: `${step.materialId}-${step.chunkIndex}-${Date.now()}`,
              materialId: step.materialId,
              title: step.title,
              chunkLabel: chunkText || null,
              sourceScope: "senior_archive",
              questionsAdded: 0,
              solutionsPaired: 0,
              status: "error",
              error: msg,
            },
          ]);
        }
      }

      if (totalStepsDone > 0) {
        const modelTag = lastModel ? ` via ${lastModel}${usedFallback ? " (fallback)" : ""}` : "";
        setExtractSummary(
          `${course.code}: Sequentially extracted ${totalStepsDone}/${steps.length} chunk${
            totalStepsDone === 1 ? "" : "s"
          }${modelTag} → +${totalQs} topic-indexed Qs, ${totalSols} solutions${
            totalFigs > 0 ? `, ${totalFigs} figures` : ""
          }${totalTbls > 0 ? `, ${totalTbls} tables` : ""}.${
            extractCancelRef.current ? " (Stopped by user)" : ""
          }`
        );
      } else if (highDemandCount === 0 && !extractCancelRef.current) {
        setExtractSummary("No new questions were added from the selected file(s).");
      }
    } catch (err) {
      const msg = formatClientApiError(
        err,
        "Model is experiencing high demand right now; please retry or switch models in Settings."
      );
      setHighDemandBanner({
        message: msg,
        affectedCount: 1,
        remainingSteps: [],
      });
    } finally {
      setExtractingQA(false);
      setExtractingMaterialId(null);
      setExtractProgress(null);
    }
  }

  async function handleAddQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!qStatement.trim()) return;
    await fetch("/api/questions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        course_id: course.id,
        topic_id: qTopicId ? Number(qTopicId) : null,
        year: Number(qYear) || 2023,
        source_course_code: qSourceCode.trim() || course.code,
        section_set: qSection,
        question_part: qPart.trim() || "Q1(a)",
        marks: Number(qMarks) || 10,
        difficulty: qDifficulty,
        statement: qStatement.trim(),
        status: "unsolved",
      }),
    });
    setQStatement("");
    setShowAdd(false);
    onRefresh();
  }

  async function updateStatus(id: number, status: QuestionStatus) {
    await fetch(`/api/questions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    onRefresh();
  }

  async function saveSolutionNotes(id: number) {
    await fetch(`/api/questions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ solution_notes: solDraft[id] ?? "" }),
    });
    onRefresh();
  }

  async function deleteQuestion(id: number) {
    await fetch(`/api/questions/${id}`, { method: "DELETE" });
    onRefresh();
  }

  async function handleGradeHandwritten(q: TermFinalQuestion) {
    const files = gradeFiles[q.id] || [];
    if (files.length === 0) {
      setGradeError((prev) => ({
        ...prev,
        [q.id]: "Please select at least 1 handwritten answer image.",
      }));
      return;
    }
    if (!geminiConfigured) {
      onOpenSettings?.();
      return;
    }

    setGradingQ(q.id);
    setGradeError((prev) => ({ ...prev, [q.id]: "" }));
    try {
      const fd = new FormData();
      const conf = gradeConfidence[q.id] || "unsure";
      fd.append("confidence", conf);
      for (const f of files) {
        fd.append("files", f);
      }
      const res = await fetch(`/api/questions/${q.id}/grade-handwritten`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          formatClientApiError(
            data?.error || `HTTP ${res.status}`,
            "Model is experiencing high demand right now; please retry or switch models in Settings."
          )
        );
      }

      setGradeResult((prev) => ({
        ...prev,
        [q.id]: {
          grade: data.grade,
          saved_paths: data.saved_paths || [],
          confidence: data.confidence || conf,
          model_used: data.model_used,
          fallback_used: Boolean(data.fallback_used),
        },
      }));
    } catch (err) {
      setGradeError((prev) => ({
        ...prev,
        [q.id]: formatClientApiError(
          err,
          "Model is experiencing high demand right now; please retry or switch models in Settings."
        ),
      }));
    } finally {
      setGradingQ(null);
    }
  }

  async function handleLogAttempt(q: TermFinalQuestion, outcome: SolveOutcome) {
    setLoggingAttemptQ(q.id);
    try {
      const graded = gradeResult[q.id];
      const conf = graded?.confidence || gradeConfidence[q.id] || "unsure";
      const res = await fetch(`/api/questions/${q.id}/log-attempt`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confidence: conf,
          outcome,
          awarded_marks: graded?.grade.awarded_marks ?? null,
          max_marks: graded?.grade.max_marks ?? q.marks,
          image_paths: graded?.saved_paths ?? [],
          ai_feedback: graded?.grade ?? null,
          add_to_mistake_graveyard: outcome !== "clean",
        }),
      });
      const data = await res.json();
      if (res.ok) {
        const msg =
          outcome === "clean"
            ? `Logged Clean (${conf}) — topic analytics updated.`
            : `Logged ${outcome.toUpperCase()} (${conf}) — added to Mistake Graveyard & flagged to re-solve.`;
        setLoggedToast((prev) => ({ ...prev, [q.id]: msg }));
        if (data.mistakeCreatedId || data.ok) {
          onRefresh();
        }
      }
    } finally {
      setLoggingAttemptQ(null);
    }
  }

  async function handleFetchSolution(
    q: TermFinalQuestion,
    regenerate = false,
    strictPrimary = false
  ) {
    if (!geminiConfigured) {
      onOpenSettings?.();
      return;
    }
    setLoadingSolQ(q.id);
    setSolError((prev) => ({ ...prev, [q.id]: "" }));
    try {
      const res = await fetch(`/api/questions/${q.id}/solution`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerate, strictPrimary }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          formatClientApiError(
            data?.error || `HTTP ${res.status}`,
            "Model is experiencing high demand right now; please retry or switch models in Settings."
          )
        );
      }
      setCachedSolutions((prev) => ({
        ...prev,
        [q.id]: data.step_by_step_solution_md || "",
      }));
      if (data.model_used) {
        setSolutionModelMeta((prev) => ({
          ...prev,
          [q.id]: { model: data.model_used, fallback: Boolean(data.fallback_used) },
        }));
      }
      onRefresh();
    } catch (err) {
      setSolError((prev) => ({
        ...prev,
        [q.id]: formatClientApiError(
          err,
          "Model is experiencing high demand right now; please retry or switch models in Settings."
        ),
      }));
    } finally {
      setLoadingSolQ(null);
    }
  }

  function toggleStepSolution(q: TermFinalQuestion) {
    const next = new Set(openSolutionIds);
    const willOpen = !next.has(q.id);
    if (willOpen) next.add(q.id);
    else next.delete(q.id);
    setOpenSolutionIds(next);

    const existing = cachedSolutions[q.id] ?? q.step_by_step_solution_md ?? "";
    if (willOpen && !existing.trim() && geminiConfigured && loadingSolQ !== q.id) {
      handleFetchSolution(q, false);
    }
  }

  function toggleDoubtSolver(qId: number) {
    setOpenDoubtIds((prev) => {
      const next = new Set(prev);
      if (next.has(qId)) next.delete(qId);
      else next.add(qId);
      return next;
    });
  }

  const totalMarksLogged = analyticsQuestions.reduce((s, q) => s + Number(q.marks || 0), 0);
  const solvedCount = analyticsQuestions.filter((q) => q.status === "solved").length;
  const resolveCount = analyticsQuestions.filter((q) => q.status === "resolve_before_exam").length;
  const solutionsReadyCount = analyticsQuestions.filter(
    (q) => Boolean((cachedSolutions[q.id] ?? q.step_by_step_solution_md ?? "").trim())
  ).length;

  return (
    <div className="space-y-6">
      {/* Calibration Trap Alert Strip */}
      {calibrationTraps.length > 0 && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50/90 p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-700" />
              <h3 className="text-xs font-bold text-rose-950">
                Confidence Calibration Traps ({calibrationTraps.length} &ldquo;Confident&rdquo; but Hint/Stuck)
              </h3>
            </div>
            <span className="rounded-full bg-rose-200/80 px-2.5 py-0.5 text-[10px] font-bold text-rose-900">
              Highest Exam Risk
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {calibrationTraps.slice(0, 6).map((trap) => (
              <span
                key={trap.id}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-950"
              >
                <span className="font-mono font-bold">{trap.question_part || `Q#${trap.question_id}`}</span>
                {trap.topic_title && <span className="text-rose-700">· {trap.topic_title}</span>}
                <span className="rounded bg-rose-100 px-1 font-mono text-[10px] uppercase text-rose-800">
                  {trap.outcome}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[#e5e0d8] bg-white p-3.5 shadow-xs">
          <p className="text-xs font-medium text-[#525866]">Indexed Questions</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#14171f]">
            {analyticsQuestions.length}
          </p>
          <p className="mt-0.5 text-[10px] text-[#8c857b]">
            {solutionsReadyCount} with step-by-step solutions
          </p>
        </div>
        <div className="rounded-xl border border-[#e5e0d8] bg-white p-3.5 shadow-xs">
          <p className="text-xs font-medium text-[#525866]">Historical Marks Tracked</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#14171f]">{totalMarksLogged}</p>
        </div>
        <div className="rounded-xl border border-[#e5e0d8] bg-white p-3.5 shadow-xs">
          <p className="text-xs font-medium text-[#525866]">Solved Rate</p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-700">
            {analyticsQuestions.length
              ? Math.round((solvedCount / analyticsQuestions.length) * 100)
              : 0}
            %
          </p>
        </div>
        <div className="rounded-xl border border-[#e5e0d8] bg-white p-3.5 shadow-xs">
          <p className="text-xs font-medium text-[#525866]">Flagged to Re-solve</p>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-700">{resolveCount}</p>
        </div>
      </div>

      {/* Topic Analytics Chart + Heatmap */}
      {chartData.length > 0 && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="rounded-2xl border border-[#e5e0d8] bg-white p-5 shadow-xs lg:col-span-7">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#14171f]">
                  <BarChart3 className="h-4 w-4 text-[#9b1c24]" />
                  Topic Weightage vs. Your Solved Marks
                </h3>
                <p className="text-xs text-[#525866]">
                  Tall red bars = high historical Term Final marks that are still unsolved.
                </p>
              </div>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 5, right: 10, left: -12, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#efeae2" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: "#525866" }}
                    angle={-22}
                    textAnchor="end"
                    height={55}
                  />
                  <YAxis tick={{ fontSize: 11, fill: "#525866" }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "12px",
                      border: "1px solid #e5e0d8",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="solvedMarks" stackId="a" name="Solved Marks" fill="#059669" radius={[0, 0, 4, 4]} />
                  <Bar dataKey="unsolvedMarks" stackId="a" name="Unsolved / Gap Marks" fill="#9b1c24" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-[#e5e0d8] bg-white p-5 shadow-xs lg:col-span-5">
            <h3 className="text-sm font-bold text-[#14171f]">
              Term-over-Term Pattern Trend
            </h3>
            <p className="mb-3 text-xs text-[#525866]">
              Which topics teachers repeat across recent BUET Term Finals.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#e5e0d8] text-[11px] uppercase text-[#8c857b]">
                    <th className="py-2 pr-2">Year</th>
                    <th className="py-2 pr-2">Solved</th>
                    <th className="py-2 pr-2">Marks</th>
                    <th className="py-2">Top Topic</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#efeae2]">
                  {scopedYearTrends.map((row) => (
                    <tr key={row.year}>
                      <td className="py-2 pr-2 font-mono font-semibold text-[#14171f]">
                        {row.year}
                      </td>
                      <td className="py-2 pr-2 font-mono text-[#525866]">
                        {row.solved_count}/{row.question_count}
                      </td>
                      <td className="py-2 pr-2 font-mono text-[#525866]">{row.total_marks}m</td>
                      <td className="py-2 text-[#14171f]">{row.top_topic}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Topic Priority Heatmap Table */}
      {rankedTopics.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-[#e5e0d8] bg-white shadow-xs">
          <div className="border-b border-[#e5e0d8] bg-[#faf9f6] px-5 py-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#525866]">
              Topic Exam-Priority Heatmap (High Weightage + Low Solve Rate = Priority Target)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#e5e0d8] text-[11px] text-[#8c857b]">
                  <th className="px-4 py-2.5 font-semibold">Topic</th>
                  <th className="px-3 py-2.5 font-semibold">Hist. Marks</th>
                  <th className="px-3 py-2.5 font-semibold">Questions</th>
                  <th className="px-3 py-2.5 font-semibold">Years Seen</th>
                  <th className="px-3 py-2.5 font-semibold">Solve Rate</th>
                  <th className="px-4 py-2.5 font-semibold">Exam Signal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efeae2]">
                {rankedTopics.map((t) => {
                  const isCritical = t.total_marks >= 12 && t.solve_rate < 50;
                  const isMedium = t.solve_rate < 80;
                  return (
                    <tr
                      key={t.id}
                      onClick={() =>
                        setTopicFilter(topicFilter === String(t.id) ? "all" : String(t.id))
                      }
                      className="cursor-pointer transition hover:bg-[#fcfbf9]"
                    >
                      <td className="px-4 py-2.5 font-semibold text-[#14171f]">{t.title}</td>
                      <td className="px-3 py-2.5 font-mono font-bold text-[#14171f]">
                        {t.total_marks}m
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[#525866]">
                        {t.solved_count}/{t.question_count}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[#525866]">
                        {t.years_appeared.join(", ")}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[#f2efe9]">
                            <div
                              className={`h-full rounded-full ${
                                t.solve_rate >= 80
                                  ? "bg-emerald-600"
                                  : t.solve_rate >= 40
                                  ? "bg-amber-500"
                                  : "bg-rose-600"
                              }`}
                              style={{ width: `${t.solve_rate}%` }}
                            />
                          </div>
                          <span className="font-mono text-[11px] font-semibold">
                            {t.solve_rate}%
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        {isCritical ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
                            <AlertTriangle className="h-3 w-3" /> High-Priority Target
                          </span>
                        ) : isMedium ? (
                          <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                            Needs Practice
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" /> Exam Ready
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Senior Archive Question Bank, CT & Lab Asset Breakdown + Dedicated Q&A Extractor */}
      {(seniorExamAssets.total > 0 || seniorExamAssets.unextractedCount > 0) && (
        <div className="rounded-2xl border border-amber-200/80 bg-amber-50/40 p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-900 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                <Archive className="h-3 w-3" /> [Senior Archive] Exam & Lab Assets
              </span>
              <span className="text-xs font-semibold text-[#14171f]">
                TF Papers: {seniorExamAssets.tf.length} · CT: {seniorExamAssets.ct.length} · Quiz/Viva:{" "}
                {seniorExamAssets.quiz.length} · Offlines: {seniorExamAssets.offlines.length} · Onlines:{" "}
                {seniorExamAssets.onlines.length} · Practice/Reports: {seniorExamAssets.practice.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {extractingQA && (
                <button
                  type="button"
                  onClick={() => {
                    extractCancelRef.current = true;
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-50"
                >
                  <Square className="h-3 w-3 fill-current" /> Stop Queue
                </button>
              )}
              <button
                type="button"
                onClick={() => handleExtractQuestions()}
                disabled={extractingQA}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[#78131a] disabled:opacity-50"
                title="Sequentially extract 1 PDF at a time: structured questions, tables, figures/diagrams, topic mapping & paired step-by-step solutions"
              >
                {extractingQA ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {extractProgress
                  ? `Extracting ${extractProgress.current}/${extractProgress.total}...`
                  : extractingQA
                  ? "Preparing Sequential Queue..."
                  : seniorExamAssets.unextractedCount > 0
                  ? `Extract Questions & Solutions (${seniorExamAssets.unextractedCount} PDFs ready)`
                  : "Extract More Questions & Solutions"}
              </button>
            </div>
          </div>

          {/* Live Sequential Chunk-by-Chunk Progress Bar */}
          {extractProgress && (
            <div className="rounded-xl border border-amber-300/70 bg-white px-3.5 py-2.5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="flex flex-wrap items-center gap-1.5 font-semibold text-[#14171f]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#9b1c24]" />
                  Step {extractProgress.current}/{extractProgress.total}:{" "}
                  <span className="text-[#9b1c24]">{extractProgress.currentTitle}</span>
                  {extractProgress.chunkLabel && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-950">
                      {extractProgress.chunkLabel}
                    </span>
                  )}
                </span>
                <span className="font-mono text-[11px] font-bold text-[#525866]">
                  {Math.round((extractProgress.current / Math.max(1, extractProgress.total)) * 100)}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#f2efe9]">
                <div
                  className="h-full rounded-full bg-[#9b1c24] transition-all duration-300"
                  style={{
                    width: `${Math.round(
                      (extractProgress.current / Math.max(1, extractProgress.total)) * 100
                    )}%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Coalesced Single High-Demand Status Banner (never spams stacked errors) */}
          {highDemandBanner && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <p className="font-semibold">{highDemandBanner.message}</p>
                  {highDemandBanner.affectedCount > 1 && (
                    <p className="text-[11px] text-amber-900/80">
                      {highDemandBanner.affectedCount} queued chunks paused cleanly so we don&apos;t flood Gemini.
                    </p>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={extractingQA}
                  onClick={() =>
                    handleExtractQuestions(undefined, {
                      retrySteps:
                        highDemandBanner.remainingSteps.length > 0
                          ? highDemandBanner.remainingSteps
                          : undefined,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-[#9b1c24] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#78131a] disabled:opacity-50"
                >
                  <RefreshCw className="h-3 w-3" /> Retry Remaining
                </button>
                <button
                  type="button"
                  onClick={() => onOpenSettings?.()}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-950 hover:bg-amber-100"
                >
                  <Settings className="h-3 w-3" /> Switch Model
                </button>
              </div>
            </div>
          )}

          {(extractSummary || extractDetails.length > 0) && (
            <div className="rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 text-xs text-[#14171f] space-y-1.5">
              {extractSummary && <p className="font-semibold">{extractSummary}</p>}
              {extractDetails.length > 0 && (
                <div className="space-y-1 border-t border-[#efeae2] pt-1.5">
                  {extractDetails.map((d) => {
                    const isFb = Boolean(d.usedFallback || d.fallbackUsed);
                    return (
                      <div
                        key={d.key}
                        className="flex flex-wrap items-center justify-between gap-2 text-[11px]"
                      >
                        <span className="truncate font-medium">
                          {d.title}
                          {d.chunkLabel ? ` · ${d.chunkLabel}` : ""}
                          {d.pairedSolutionTitle ? ` ↔ ${d.pairedSolutionTitle}` : ""}
                          {d.modelUsed && (
                            <span
                              className={`ml-1.5 rounded px-1 py-0.2 font-mono text-[9px] font-semibold ${
                                isFb
                                  ? "bg-amber-100 text-amber-950 border border-amber-300"
                                  : "bg-[#f2efe9] text-[#525866]"
                              }`}
                            >
                              {d.modelUsed}
                              {isFb ? " (fallback)" : ""}
                            </span>
                          )}
                        </span>
                        <span
                          className={`font-mono text-[10px] font-semibold ${
                            d.status === "analyzed" ? "text-emerald-700" : "text-rose-700"
                          }`}
                        >
                          {d.status === "analyzed"
                            ? `+${d.questionsAdded} Qs · ${d.solutionsPaired} sols${
                                d.figuresRendered ? ` · ${d.figuresRendered} figs` : ""
                              }${d.tablesExtracted ? ` · ${d.tablesExtracted} tbls` : ""}`
                            : d.error || "Skipped"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto pr-1">
            {[
              ...seniorExamAssets.tf,
              ...seniorExamAssets.ct,
              ...seniorExamAssets.quiz,
              ...seniorExamAssets.offlines,
              ...seniorExamAssets.onlines,
              ...seniorExamAssets.practice,
            ]
              .slice(0, 30)
              .map((m) => {
                const isExtracted = Boolean(m.ai_summary?.startsWith("[Q&A Extracted]"));
                const wasFallback = Boolean(m.used_fallback);
                const canExtract =
                  m.mime_type === "application/pdf" || m.mime_type.startsWith("image/");
                return (
                  <div
                    key={m.id}
                    className={`inline-flex items-center gap-1 rounded-lg border bg-white px-2 py-1 text-[10px] font-semibold text-amber-950 ${
                      wasFallback
                        ? "border-amber-400 bg-amber-50/70"
                        : isExtracted
                        ? "border-emerald-300 bg-emerald-50/40"
                        : "border-amber-200"
                    }`}
                  >
                    <a
                      href={`/api/materials/${m.id}/file`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 hover:underline"
                      title={`Open ${m.title}`}
                    >
                      <span className="rounded bg-amber-100 px-1 font-mono text-[9px] uppercase text-amber-900">
                        {(m.archive_category || m.kind).replace("_", " ")}
                      </span>
                      <span className="max-w-40 truncate">{m.title}</span>
                      <ExternalLink className="h-2.5 w-2.5 opacity-60" />
                    </a>
                    {wasFallback && (
                      <span
                        className="rounded bg-amber-200/80 px-1 font-mono text-[8px] font-bold text-amber-950"
                        title={`Extracted with fallback model: ${m.model_used || "fallback"}`}
                      >
                        Fallback
                      </span>
                    )}
                    {canExtract && (
                      <button
                        type="button"
                        disabled={extractingQA}
                        onClick={() =>
                          handleExtractQuestions(m.id, { strictPrimary: wasFallback })
                        }
                        title={
                          wasFallback
                            ? `Extracted via fallback (${m.model_used || "fallback"}) — click to re-extract on primary model (gemini-4-hydrogen)`
                            : isExtracted
                            ? `Already extracted — click to re-extract ${m.title}`
                            : `Extract structured questions, figures & tables from ${m.title} (auto-chunked if large)`
                        }
                        className={`ml-0.5 rounded px-1 py-0.5 text-[9px] font-bold transition disabled:opacity-40 ${
                          wasFallback
                            ? "bg-amber-600 text-white hover:bg-amber-700"
                            : isExtracted
                            ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                            : "bg-[#9b1c24]/10 text-[#9b1c24] hover:bg-[#9b1c24] hover:text-white"
                        }`}
                      >
                        {extractingMaterialId === m.id ? (
                          <Loader2 className="h-2.5 w-2.5 animate-spin" />
                        ) : wasFallback ? (
                          "Re-run Hydrogen"
                        ) : isExtracted ? (
                          "✓"
                        ) : (
                          "Extract"
                        )}
                      </button>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Question Bank Controls + Serial Topic Solving Mode Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-[#e5e0d8] bg-white p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setSolveMode("list")}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 transition ${
                solveMode === "list"
                  ? "bg-[#14171f] text-white"
                  : "text-[#525866] hover:text-[#14171f]"
              }`}
            >
              <Layers className="h-3.5 w-3.5" /> Topic-Wise (Serial)
            </button>
            <button
              type="button"
              onClick={() => {
                setSolveMode("serial");
                setSerialIdx(0);
              }}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 transition ${
                solveMode === "serial"
                  ? "bg-[#9b1c24] text-white"
                  : "text-[#525866] hover:text-[#14171f]"
              }`}
            >
              <ListOrdered className="h-3.5 w-3.5" /> Serial Stepper
            </button>
          </div>

          <select
            value={topicFilter}
            onChange={(e) => {
              setTopicFilter(e.target.value);
              setSerialIdx(0);
            }}
            className="rounded-xl border border-[#dcd6cc] bg-white px-3 py-1.5 text-xs font-medium"
          >
            <option value="all">All Syllabus Topics</option>
            {topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>

          <select
            value={evalTypeFilter}
            onChange={(e) => {
              setEvalTypeFilter(e.target.value as typeof evalTypeFilter);
              setSerialIdx(0);
            }}
            className="rounded-xl border border-[#dcd6cc] bg-white px-2.5 py-1.5 text-xs font-medium"
          >
            <option value="all">All Eval Types</option>
            <option value="term_final">Term Final</option>
            <option value="ct">CT</option>
            <option value="lab_quiz">Lab Quiz</option>
          </select>

          <select
            value={scopeFilter}
            onChange={(e) => {
              setScopeFilter(e.target.value as typeof scopeFilter);
              setSerialIdx(0);
            }}
            className="rounded-xl border border-[#dcd6cc] bg-white px-2.5 py-1.5 text-xs font-medium"
          >
            <option value="all">All Sources ({scopeCounts.all})</option>
            <option value="senior_archive">[Senior Archive] ({scopeCounts.senior})</option>
            <option value="current_batch">Current Batch ({scopeCounts.current})</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as typeof statusFilter);
              setSerialIdx(0);
            }}
            className="rounded-xl border border-[#dcd6cc] bg-white px-3 py-1.5 text-xs font-medium"
          >
            <option value="all">All Statuses</option>
            <option value="unsolved">Unsolved</option>
            <option value="resolve_before_exam">Re-solve Before Exam</option>
            <option value="solved">Solved</option>
          </select>

          <select
            value={yearFilter}
            onChange={(e) => {
              setYearFilter(e.target.value);
              setSerialIdx(0);
            }}
            className="rounded-xl border border-[#dcd6cc] bg-white px-3 py-1.5 text-xs font-medium"
          >
            <option value="all">All Years</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <button
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#78131a]"
        >
          <Plus className="h-3.5 w-3.5" /> Log Term Final Question
        </button>
      </div>

      {/* Add Question Form */}
      {showAdd && (
        <form
          onSubmit={handleAddQuestion}
          className="rounded-2xl border border-[#e5e0d8] bg-white p-4 shadow-xs space-y-3"
        >
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <input
              type="number"
              value={qYear}
              onChange={(e) => setQYear(e.target.value)}
              placeholder="Year (2023)"
              className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
            />
            <input
              type="text"
              value={qSourceCode}
              onChange={(e) => setQSourceCode(e.target.value)}
              placeholder={`Code (${course.old_equivalent || course.code})`}
              title="Use legacy code like CSE 203 or MATH 247 if from older batch paper"
              className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
            />
            <select
              value={qSection}
              onChange={(e) => setQSection(e.target.value)}
              className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
            >
              <option value="Section A">Section A</option>
              <option value="Section B">Section B</option>
            </select>
            <input
              type="text"
              value={qPart}
              onChange={(e) => setQPart(e.target.value)}
              placeholder="Q2(a)"
              className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
            />
            <input
              type="number"
              value={qMarks}
              onChange={(e) => setQMarks(e.target.value)}
              placeholder="Marks"
              className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
            />
            <select
              value={qDifficulty}
              onChange={(e) => setQDifficulty(e.target.value as QuestionDifficulty)}
              className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
            >
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </div>

          <select
            value={qTopicId}
            onChange={(e) => setQTopicId(e.target.value)}
            className="w-full rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
          >
            <option value="">Map to Syllabus Topic...</option>
            {topics.map((t) => (
              <option key={t.id} value={t.id}>
                [{t.module_group}] {t.title}
              </option>
            ))}
          </select>

          <textarea
            rows={2}
            required
            value={qStatement}
            onChange={(e) => setQStatement(e.target.value)}
            placeholder="Paste or type the Term Final problem statement..."
            className="w-full rounded-xl border border-[#dcd6cc] bg-[#faf9f6] p-3 text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="rounded-xl border border-[#dcd6cc] px-3 py-1.5 text-xs font-semibold text-[#525866]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#14171f] px-4 py-1.5 text-xs font-semibold text-white"
            >
              Save Question
            </button>
          </div>
        </form>
      )}

      {/* Serial Topic Question-Solving Stepper Header */}
      {solveMode === "serial" && filteredQuestions.length > 0 && (
        <div className="rounded-2xl border border-[#9b1c24]/25 bg-white p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-bold text-[#14171f]">
                <ListOrdered className="h-4 w-4 text-[#9b1c24]" />
                Serial Question-Solving Sequence ({safeSerialIdx + 1} of {filteredQuestions.length})
              </p>
              <p className="text-[11px] text-[#525866]">
                Ordered chronologically by year → section → question part. Grade handwritten answers, reveal solutions, or ask Kenji & Aoi step by step.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeSerialIdx === 0}
                onClick={() => setSerialIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-1.5 text-xs font-semibold text-[#14171f] hover:bg-[#f2efe9] disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Previous
              </button>
              <button
                type="button"
                disabled={safeSerialIdx >= filteredQuestions.length - 1}
                onClick={() =>
                  setSerialIdx((i) => Math.min(filteredQuestions.length - 1, i + 1))
                }
                className="inline-flex items-center gap-1 rounded-xl bg-[#9b1c24] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#78131a] disabled:opacity-40"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {filteredQuestions.map((item, idx) => {
              const isCurrent = idx === safeSerialIdx;
              const statusCls =
                item.status === "solved"
                  ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                  : item.status === "resolve_before_exam"
                  ? "border-amber-300 bg-amber-50 text-amber-900"
                  : "border-[#e5e0d8] bg-[#faf9f6] text-[#525866]";
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSerialIdx(idx)}
                  className={`rounded-lg border px-2 py-1 font-mono text-[10px] font-bold transition ${
                    isCurrent
                      ? "border-[#9b1c24] bg-[#9b1c24] text-white shadow-xs"
                      : `${statusCls} hover:border-[#14171f]`
                  }`}
                >
                  #{idx + 1} · {item.year} {item.question_part}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Question List (or Active Serial Question) */}
      {filteredQuestions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#dcd6cc] bg-white p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-[#14171f]">No questions match these filters yet</p>
          <p className="mx-auto max-w-lg text-xs text-[#525866]">
            {seniorExamAssets.unextractedCount > 0
              ? `Found ${seniorExamAssets.unextractedCount} unextracted Term Final / CT / Quiz / Solution PDFs in ${course.code}. Click below to extract structured questions & pair step-by-step solutions automatically with Gemini 4 Hydrogen.`
              : "Log questions manually above, switch source filters, or run Scan All Resources to index newly added files."}
          </p>
          {seniorExamAssets.unextractedCount > 0 && (
            <button
              type="button"
              disabled={extractingQA}
              onClick={() => handleExtractQuestions()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#78131a] disabled:opacity-50"
            >
              {extractingQA ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {extractingQA
                ? "Extracting Questions & Solutions..."
                : `Extract Questions & Solutions (${seniorExamAssets.unextractedCount} PDFs)`}
            </button>
          )}
        </div>
      ) : (
        (() => {
          const renderQuestionCard = (q: TermFinalQuestion, serialNum?: number) => {
            const isOpen = expandedQ === q.id;
            const isGradeOpen = openGradeQ === q.id;
            const isSolutionOpen = openSolutionIds.has(q.id);
            const isDoubtOpen = openDoubtIds.has(q.id);
            const solutionText = cachedSolutions[q.id] ?? q.step_by_step_solution_md ?? "";
            const isLegacy =
              q.source_course_code &&
              q.source_course_code.toUpperCase() !== course.code.toUpperCase();
            const isCalibrationTrap =
              q.last_confidence === "confident" &&
              q.last_outcome &&
              q.last_outcome !== "clean";
            const selectedConf = gradeConfidence[q.id] || q.last_confidence || "unsure";
            const currentGrade = gradeResult[q.id];

            return (
              <div
                key={q.id}
                className="rounded-2xl border border-[#e5e0d8] bg-white p-4 shadow-xs space-y-3"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {typeof serialNum === "number" && (
                        <span className="rounded-md bg-[#9b1c24]/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#9b1c24]">
                          #{serialNum}
                        </span>
                      )}
                      <span className="rounded-md bg-[#14171f] px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                        {q.year} · {q.section_set} · {q.question_part}
                      </span>
                      {q.source_scope === "senior_archive" && (
                        <span
                          className="rounded-md border border-amber-300 bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-950"
                          title={q.source_label || "Senior Archive"}
                        >
                          [Senior Archive]{q.source_label && q.source_label !== "Senior Archive" ? ` · ${q.source_label.slice(0, 26)}` : ""}
                        </span>
                      )}
                      {q.eval_type && q.eval_type !== "term_final" && (
                        <span className="rounded-md bg-sky-100 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-sky-900">
                          {q.eval_type.replace("_", " ")}
                        </span>
                      )}
                      <span className="rounded-md bg-[#f2efe9] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#14171f]">
                        {q.marks} marks
                      </span>
                      {isLegacy && (
                        <span className="rounded-md bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-900">
                          {q.source_course_code} → {course.code}
                        </span>
                      )}
                      {q.topic_title && (
                        <span className="rounded-md bg-[#9b1c24]/10 px-2 py-0.5 text-[11px] font-semibold text-[#9b1c24]">
                          {q.topic_title}
                        </span>
                      )}
                      <span className="rounded-md border border-[#e5e0d8] px-1.5 py-0.5 text-[10px] uppercase text-[#8c857b]">
                        {q.difficulty}
                      </span>
                      {Boolean(q.used_fallback) && (
                        <span
                          className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-950"
                          title={`Generated via fallback model (${q.model_used || "fallback"}) — you can re-extract or regenerate on gemini-4-hydrogen`}
                        >
                          Fallback: {q.model_used || "fallback"}
                          {q.material_id && (
                            <button
                              type="button"
                              disabled={extractingQA}
                              onClick={() =>
                                handleExtractQuestions(q.material_id!, { strictPrimary: true })
                              }
                              className="ml-0.5 rounded bg-amber-600 px-1 py-0.2 text-[9px] font-bold text-white hover:bg-amber-700 disabled:opacity-40"
                            >
                              Re-run Hydrogen
                            </button>
                          )}
                        </span>
                      )}
                      {q.solve_count > 0 && (
                        <span className="inline-flex items-center gap-0.5 font-mono text-[11px] text-emerald-700">
                          <RotateCcw className="h-3 w-3" /> ×{q.solve_count}
                        </span>
                      )}
                      {isCalibrationTrap ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                          <AlertTriangle className="h-3 w-3" /> Confident but {q.last_outcome}
                        </span>
                      ) : q.last_confidence && q.last_outcome ? (
                        <span className="rounded-full bg-[#f2efe9] px-2 py-0.5 text-[10px] font-semibold text-[#525866]">
                          Last: {q.last_outcome} ({q.last_confidence})
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-2 text-sm leading-relaxed text-[#14171f]">
                      <RichMathContent text={q.statement} inline />
                    </div>

                    {/* Extracted Tables & Figures / Drawings / Diagrams */}
                    <QuestionVisualsBlock question={q} />
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <select
                      value={q.status}
                      onChange={(e) => updateStatus(q.id, e.target.value as QuestionStatus)}
                      className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold focus:outline-none ${STATUS_STYLE[q.status].cls}`}
                    >
                      <option value="unsolved">Unsolved</option>
                      <option value="resolve_before_exam">Re-solve Before Exam</option>
                      <option value="solved">Solved</option>
                    </select>

                    <button
                      onClick={() => {
                        setExpandedQ(isOpen ? null : q.id);
                        if (!(q.id in solDraft)) {
                          setSolDraft((prev) => ({ ...prev, [q.id]: q.solution_notes || "" }));
                        }
                      }}
                      className="rounded-xl border border-[#e5e0d8] p-1.5 text-[#525866] hover:bg-[#f2efe9]"
                      title="Personal notes"
                    >
                      {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </button>

                    <button
                      onClick={() => deleteQuestion(q.id)}
                      className="rounded-xl p-1.5 text-[#8c857b] hover:bg-rose-50 hover:text-rose-700"
                      title="Delete question"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Action Bar: Handwritten Grading + Expandable Step-by-Step Solution + Anime Nerd Doubt-Solver */}
                <div className="flex flex-wrap items-center gap-2 border-t border-[#efeae2] pt-2.5">
                  <button
                    type="button"
                    onClick={() => setOpenGradeQ(isGradeOpen ? null : q.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-semibold transition ${
                      isGradeOpen
                        ? "border-[#9b1c24] bg-[#9b1c24] text-white"
                        : "border-[#dcd6cc] bg-[#faf9f6] text-[#14171f] hover:border-[#9b1c24]/50"
                    }`}
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Grade Handwritten / Log Attempt
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleStepSolution(q)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-semibold transition ${
                      isSolutionOpen
                        ? "border-emerald-700 bg-emerald-700 text-white"
                        : solutionText
                        ? "border-emerald-300 bg-emerald-50/70 text-emerald-950 hover:border-emerald-500"
                        : "border-[#dcd6cc] bg-[#faf9f6] text-[#14171f] hover:border-emerald-600/50"
                    }`}
                  >
                    <BookOpenCheck className="h-3.5 w-3.5" />
                    {isSolutionOpen ? "Hide Step-by-Step Solution" : "Step-by-Step Solution"}
                    {!isSolutionOpen && solutionText && (
                      <span className="rounded bg-emerald-600 px-1.5 py-0.2 font-mono text-[9px] font-bold text-white">
                        Ready
                      </span>
                    )}
                    {isSolutionOpen ? (
                      <ChevronUp className="h-3 w-3" />
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleDoubtSolver(q.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-semibold transition ${
                      isDoubtOpen
                        ? "border-[#14171f] bg-[#14171f] text-white"
                        : "border-[#dcd6cc] bg-[#faf9f6] text-[#14171f] hover:border-[#14171f]/50"
                    }`}
                  >
                    <MessageCircleQuestion className="h-3.5 w-3.5" />
                    {isDoubtOpen ? "Hide Doubt-Solver" : "Ask Anime Nerd Doubt-Solver"}
                  </button>
                </div>

                {/* Panel 1: Handwritten Grading + Confidence Calibration Logging */}
                {isGradeOpen && (
                  <div className="rounded-xl border border-[#e5e0d8] bg-[#faf9f6] p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-[#14171f]">
                          Upload Handwritten Answer & Grade with Gemini 4 Hydrogen
                        </p>
                        <p className="text-[11px] text-[#525866]">
                          Images save locally in <code>./data/uploads/</code>. Pick your confidence before logging to catch overconfidence traps.
                        </p>
                      </div>

                      {/* Confidence Selector */}
                      <div className="flex items-center gap-1 rounded-xl border border-[#e5e0d8] bg-white p-1">
                        <span className="px-1.5 text-[10px] font-bold uppercase text-[#8c857b]">
                          Confidence:
                        </span>
                        {CONFIDENCE_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setGradeConfidence((prev) => ({ ...prev, [q.id]: opt.id }))
                            }
                            className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                              selectedConf === opt.id
                                ? opt.id === "confident"
                                  ? "bg-[#9b1c24] text-white"
                                  : "bg-[#14171f] text-white"
                                : "text-[#525866] hover:bg-[#f2efe9]"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#dcd6cc] bg-white px-3 py-2 text-xs font-semibold text-[#14171f] hover:bg-[#f2efe9]">
                        <Camera className="h-3.5 w-3.5 text-[#9b1c24]" />
                        <span>
                          {(gradeFiles[q.id]?.length || 0) > 0
                            ? `${gradeFiles[q.id].length} page(s) selected`
                            : "Choose Handwritten Photo(s)"}
                        </span>
                        <input
                          type="file"
                          multiple
                          accept="image/*,.heic,.heif,.pdf"
                          className="hidden"
                          onChange={(e) => {
                            const list = Array.from(e.target.files || []);
                            setGradeFiles((prev) => ({ ...prev, [q.id]: list }));
                          }}
                        />
                      </label>

                      <button
                        type="button"
                        disabled={gradingQ === q.id || (gradeFiles[q.id]?.length || 0) === 0}
                        onClick={() => handleGradeHandwritten(q)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#78131a] disabled:opacity-45"
                      >
                        {gradingQ === q.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        {gradingQ === q.id ? "Grading Handwritten Pages..." : "Grade Handwritten"}
                      </button>

                      {/* Quick Manual Attempt Logging (even without photo) */}
                      <div className="ml-auto flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-semibold uppercase text-[#8c857b]">
                          Quick Log:
                        </span>
                        <button
                          type="button"
                          disabled={loggingAttemptQ === q.id}
                          onClick={() => handleLogAttempt(q, "clean")}
                          className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                        >
                          Clean
                        </button>
                        <button
                          type="button"
                          disabled={loggingAttemptQ === q.id}
                          onClick={() => handleLogAttempt(q, "hint")}
                          className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                        >
                          Needed Hint
                        </button>
                        <button
                          type="button"
                          disabled={loggingAttemptQ === q.id}
                          onClick={() => handleLogAttempt(q, "stuck")}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-800 hover:bg-rose-100"
                        >
                          Stuck
                        </button>
                      </div>
                    </div>

                    {gradeError[q.id] && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
                        <span>{gradeError[q.id]}</span>
                        <button
                          type="button"
                          onClick={() => onOpenSettings?.()}
                          className="rounded-lg border border-rose-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-rose-900 hover:bg-rose-100"
                        >
                          Switch Model
                        </button>
                      </div>
                    )}

                    {loggedToast[q.id] && (
                      <p className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900">
                        {loggedToast[q.id]}
                      </p>
                    )}

                    {/* Gemini 4 Hydrogen Grade Feedback Card */}
                    {currentGrade && (
                      <div className="rounded-xl border border-[#dcd6cc] bg-white p-3.5 space-y-2.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#efeae2] pb-2">
                          <div className="flex items-center gap-2">
                            <span className="rounded-lg bg-[#14171f] px-2.5 py-1 font-mono text-xs font-bold text-white">
                              {currentGrade.grade.awarded_marks} / {currentGrade.grade.max_marks} marks
                            </span>
                            <span className="rounded-full bg-[#f2efe9] px-2 py-0.5 text-[11px] font-semibold text-[#525866]">
                              Suggested: {currentGrade.grade.suggested_outcome.toUpperCase()}
                            </span>
                            {currentGrade.model_used && (
                              <span
                                className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                                  currentGrade.fallback_used
                                    ? "border-amber-300 bg-amber-50 text-amber-900"
                                    : "border-[#e5e0d8] bg-[#faf9f6] text-[#525866]"
                                }`}
                              >
                                {currentGrade.model_used}
                                {currentGrade.fallback_used ? " (fallback)" : ""}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={loggingAttemptQ === q.id}
                              onClick={() => handleLogAttempt(q, "clean")}
                              className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                            >
                              Save as Clean
                            </button>
                            <button
                              type="button"
                              disabled={loggingAttemptQ === q.id}
                              onClick={() => handleLogAttempt(q, "hint")}
                              className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-700"
                            >
                              Save as Hint → Graveyard
                            </button>
                            <button
                              type="button"
                              disabled={loggingAttemptQ === q.id}
                              onClick={() => handleLogAttempt(q, "stuck")}
                              className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-700"
                            >
                              Save as Stuck → Graveyard
                            </button>
                          </div>
                        </div>

                        <div className="font-medium text-[#14171f]">
                          <RichMathContent text={currentGrade.grade.summary} inline />
                        </div>

                        {currentGrade.grade.step_by_step_feedback.length > 0 && (
                          <div>
                            <p className="text-[11px] font-bold uppercase text-[#525866]">
                              Step-by-Step Feedback
                            </p>
                            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[#14171f]">
                              {currentGrade.grade.step_by_step_feedback.map((line, i) => (
                                <li key={i}>
                                  <RichMathContent text={line} inline />
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {currentGrade.grade.mistakes_found.length > 0 && (
                          <div className="rounded-lg bg-rose-50/80 p-2.5">
                            <p className="text-[11px] font-bold uppercase text-rose-800">
                              Mistakes Found
                            </p>
                            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-rose-950">
                              {currentGrade.grade.mistakes_found.map((m, i) => (
                                <li key={i}>
                                  <RichMathContent text={m} inline />
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {currentGrade.grade.improvement_tip && (
                          <div className="rounded-lg bg-emerald-50/80 px-2.5 py-2 text-emerald-950">
                            <strong>Exam Tip:</strong>{" "}
                            <RichMathContent text={currentGrade.grade.improvement_tip} inline />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Panel 2: Collapsed-by-Default Expandable Step-by-Step Solution */}
                {isSolutionOpen && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200/70 pb-2">
                      <span className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-emerald-950">
                        <BookOpenCheck className="h-4 w-4 text-emerald-700" />
                        Step-by-Step Solution
                        {(solutionModelMeta[q.id] || q.model_used) && (
                          <span
                            className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                              (solutionModelMeta[q.id]?.fallback ?? Boolean(q.used_fallback))
                                ? "border-amber-300 bg-amber-50 text-amber-950"
                                : "border-emerald-200 bg-white text-emerald-900"
                            }`}
                          >
                            {solutionModelMeta[q.id]?.model || q.model_used}
                            {(solutionModelMeta[q.id]?.fallback ?? Boolean(q.used_fallback))
                              ? " (fallback)"
                              : ""}
                          </span>
                        )}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(solutionModelMeta[q.id]?.fallback ?? Boolean(q.used_fallback)) && (
                          <button
                            type="button"
                            disabled={loadingSolQ === q.id}
                            onClick={() => handleFetchSolution(q, true, true)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#9b1c24] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#78131a] disabled:opacity-50"
                            title="Regenerate strictly on your primary model (gemini-4-hydrogen) without falling back"
                          >
                            <Sparkles className="h-3 w-3" /> Regenerate on Hydrogen
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={loadingSolQ === q.id}
                          onClick={() => handleFetchSolution(q, true, false)}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-50 disabled:opacity-50"
                        >
                          {loadingSolQ === q.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3 w-3" />
                          )}
                          {solutionText ? "Regenerate" : "Generate Solution"}
                        </button>
                      </div>
                    </div>

                    {solError[q.id] && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
                        <span>{solError[q.id]}</span>
                        <button
                          type="button"
                          onClick={() => onOpenSettings?.()}
                          className="rounded-lg border border-rose-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-rose-900 hover:bg-rose-100"
                        >
                          Switch Model
                        </button>
                      </div>
                    )}

                    {loadingSolQ === q.id ? (
                      <div className="flex items-center gap-2 py-4 text-xs text-emerald-900">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Writing BUET-style full-marks step-by-step solution...
                      </div>
                    ) : solutionText ? (
                      <div className="rounded-xl border border-emerald-200/70 bg-white p-3.5 text-xs leading-relaxed text-[#14171f]">
                        <RichMathContent text={solutionText} />
                      </div>
                    ) : (
                      <p className="text-xs text-emerald-900">
                        No solution cached yet. Click <strong>Generate Solution</strong> above to create and save one locally.
                      </p>
                    )}
                  </div>
                )}

                {/* Panel 3: Built-In Anime Nerd Doubt-Solver Duo (Male / Female) */}
                {isDoubtOpen && (
                  <QuestionDoubtSolver
                    question={q}
                    topics={topics}
                    materials={materials}
                    includeSeniorArchive={includeSeniorArchiveInAi}
                    onToggleSeniorArchive={onToggleSeniorInAi}
                    geminiConfigured={geminiConfigured}
                    onOpenSettings={() => onOpenSettings?.()}
                  />
                )}

                {/* Personal Quick Notes */}
                {isOpen && (
                  <div className="border-t border-[#efeae2] pt-3">
                    <label className="mb-1 block text-[11px] font-semibold uppercase text-[#8c857b]">
                      Personal Solution Sketch / Key Pitfalls
                    </label>
                    <textarea
                      rows={2}
                      value={solDraft[q.id] ?? q.solution_notes ?? ""}
                      onChange={(e) =>
                        setSolDraft((prev) => ({ ...prev, [q.id]: e.target.value }))
                      }
                      placeholder="Write the key proof idea, recurrence, complexity, or sign-error trap..."
                      className="w-full rounded-xl border border-[#dcd6cc] bg-[#faf9f6] p-2.5 text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
                    />
                    <div className="mt-2 flex justify-end">
                      <button
                        onClick={() => saveSolutionNotes(q.id)}
                        className="rounded-lg bg-[#14171f] px-3 py-1 text-xs font-semibold text-white"
                      >
                        Save Solution Note
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          };

          if (solveMode === "serial") {
            return (
              <div className="space-y-3">
                {displayedQuestions.map((q) => renderQuestionCard(q, safeSerialIdx + 1))}
              </div>
            );
          }

          return (
            <div className="space-y-4">
              {topicQuestionGroups.length > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#525866]">
                    Grouped into <strong>{topicQuestionGroups.length}</strong> Syllabus Topics (
                    {filteredQuestions.length} questions arranged serially by year → section → Q#)
                  </span>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setCollapsedTopicIds(new Set())}
                      className="font-semibold text-[#9b1c24] hover:underline"
                    >
                      Expand All
                    </button>
                    <span className="text-[#c8c0b4]">·</span>
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedTopicIds(new Set(topicQuestionGroups.map((g) => g.topicId)))
                      }
                      className="font-semibold text-[#525866] hover:underline"
                    >
                      Collapse All
                    </button>
                  </div>
                </div>
              )}

              {topicQuestionGroups.map((group) => {
                const isCollapsed = collapsedTopicIds.has(group.topicId);
                return (
                  <section
                    key={group.topicId}
                    className="overflow-hidden rounded-2xl border border-[#e5e0d8] bg-[#faf9f6] shadow-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5e0d8] bg-white px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleTopicCollapse(group.topicId)}
                        className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-left"
                      >
                        {isCollapsed ? (
                          <ChevronDown className="h-4 w-4 shrink-0 text-[#8c857b]" />
                        ) : (
                          <ChevronUp className="h-4 w-4 shrink-0 text-[#9b1c24]" />
                        )}
                        <span className="rounded-md bg-[#14171f]/8 px-2 py-0.5 font-mono text-[10px] font-bold text-[#525866]">
                          {group.moduleGroup}
                        </span>
                        <h4 className="text-sm font-bold text-[#14171f]">{group.topicTitle}</h4>
                      </button>

                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="rounded-lg border border-[#e5e0d8] bg-[#faf9f6] px-2 py-0.5 font-mono font-semibold text-[#14171f]">
                          {group.questions.length} Qs · {group.totalMarks}m
                        </span>
                        <div className="flex items-center gap-1.5">
                          <div className="h-1.5 w-14 overflow-hidden rounded-full bg-[#efeae2]">
                            <div
                              className={`h-full rounded-full ${
                                group.solveRate >= 80
                                  ? "bg-emerald-600"
                                  : group.solveRate >= 40
                                  ? "bg-amber-500"
                                  : "bg-[#9b1c24]"
                              }`}
                              style={{ width: `${group.solveRate}%` }}
                            />
                          </div>
                          <span className="font-mono font-semibold text-[#525866]">
                            {group.solvedCount}/{group.questions.length} ({group.solveRate}%)
                          </span>
                        </div>
                        {group.topicId > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setTopicFilter(String(group.topicId));
                              setSolveMode("serial");
                              setSerialIdx(0);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#9b1c24]/10 px-2 py-0.5 text-[10px] font-bold text-[#9b1c24] hover:bg-[#9b1c24] hover:text-white transition"
                            title={`Solve all ${group.questions.length} questions in "${group.topicTitle}" serially`}
                          >
                            <ListOrdered className="h-3 w-3" /> Solve Serially
                          </button>
                        )}
                      </div>
                    </div>

                    {!isCollapsed && (
                      <div className="space-y-3 p-3.5">
                        {group.questions.map((q, idx) => renderQuestionCard(q, idx + 1))}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          );
        })()
      )}
    </div>
  );
}
