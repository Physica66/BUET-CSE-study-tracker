"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  BookOpen,
  BookOpenCheck,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Flame,
  FolderOpen,
  Layers,
  Loader2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { formatClientApiError } from "@/lib/gemini-errors";
import { groupQuestionsByTopic } from "@/lib/question-sorting";
import { QuestionVisualsBlock } from "./QuestionVisualsBlock";
import { RichMathContent } from "./RichMathContent";
import { TopicResourcePicker } from "./TopicResourcePicker";
import type {
  ConfidenceLevel,
  Course,
  ExamHubType,
  ExamPrepHubState,
  Material,
  MistakeEntry,
  ModelTestAttemptRecord,
  ModelTestRecord,
  QuestionStatus,
  TermFinalQuestion,
  TopicAnalytics,
  TopicFormula,
} from "@/lib/types";

interface ExamPrepHubProps {
  course: Course;
  hubType: ExamHubType;
  topics: TopicAnalytics[];
  materials: Material[];
  questions: TermFinalQuestion[];
  mistakes: MistakeEntry[];
  formulas: TopicFormula[];
  includeSeniorArchiveInAi?: boolean;
  onToggleSeniorInAi?: (next: boolean) => void;
  geminiConfigured: boolean;
  onRefresh: () => void;
  onOpenSettings: () => void;
}

type HubPanel =
  | "resources"
  | "qbank"
  | "patterns"
  | "slides"
  | "important"
  | "cheat_sheet"
  | "model_test";

const HUB_META: Record<
  ExamHubType,
  { title: string; badge: string; desc: string; defaultMins: number }
> = {
  term_final: {
    title: "Term Final Prep Hub",
    badge: "Theory · Full Term Final",
    desc: "Full-scope BUET Term Final preparation: resources, past paper analytics, ranked high-ROI topics, exam-night cheat sheet, and timed 3-hour sectioned model tests.",
    defaultMins: 180,
  },
  ct: {
    title: "Class Test (CT) Prep Hub",
    badge: "Theory · Focused CT",
    desc: "Scope down to your upcoming CT syllabus topics for targeted slides, past CT questions, pattern traps, compact cheat sheet, and 25-minute model tests.",
    defaultMins: 25,
  },
  lab_quiz: {
    title: "Lab Quiz Prep Hub",
    badge: "Sessional Only · Timed Lab Quiz",
    desc: "Sessional lab quiz prep: lab sheets, output prediction, bug-spotting, complexity drills, mistake traps, and timed 30-minute model lab quizzes.",
    defaultMins: 30,
  },
};

export function ExamPrepHub({
  course,
  hubType,
  topics,
  materials,
  questions,
  mistakes,
  formulas,
  includeSeniorArchiveInAi = false,
  onToggleSeniorInAi,
  geminiConfigured,
  onRefresh,
  onOpenSettings,
}: ExamPrepHubProps) {
  const meta = HUB_META[hubType];

  const [hubState, setHubState] = useState<ExamPrepHubState | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>(topics.map((t) => t.id));
  const [selectedMaterialIds, setSelectedMaterialIds] = useState<number[]>([]);
  const [activePanel, setActivePanel] = useState<HubPanel>("important");

  // Cheat Sheet state
  const [generatingCheat, setGeneratingCheat] = useState(false);
  const [cheatError, setCheatError] = useState<string | null>(null);
  const [copiedCheat, setCopiedCheat] = useState(false);

  // Quick add question & topic-wise collapsible Q-Bank state inside hub
  const [showAddQ, setShowAddQ] = useState(false);
  const [qTopicId, setQTopicId] = useState("");
  const [qYear, setQYear] = useState(String(new Date().getFullYear()));
  const [qPart, setQPart] = useState(hubType === "term_final" ? "Q1(a)" : "Q1");
  const [qMarks, setQMarks] = useState(hubType === "term_final" ? "12" : "5");
  const [qStatement, setQStatement] = useState("");
  const [collapsedHubTopics, setCollapsedHubTopics] = useState<Set<number>>(new Set());
  const [openHubSolIds, setOpenHubSolIds] = useState<Set<number>>(new Set());

  // Model tests & timed runner state
  const [tests, setTests] = useState<ModelTestRecord[]>([]);
  const [attempts, setAttempts] = useState<ModelTestAttemptRecord[]>([]);
  const [generatingTest, setGeneratingTest] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [activeTestId, setActiveTestId] = useState<number | null>(null);
  const [remainingSecs, setRemainingSecs] = useState<number>(meta.defaultMins * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [studentAnswers, setStudentAnswers] = useState<Record<string, string>>({});
  const [revealedKeys, setRevealedKeys] = useState<Set<string>>(new Set());
  const [solutionFile, setSolutionFile] = useState<File | null>(null);
  const [attemptConfidence, setAttemptConfidence] = useState<ConfidenceLevel>("unsure");
  const [gradingAttempt, setGradingAttempt] = useState(false);

  const loadHubAndTests = useCallback(async () => {
    const [hubRes, testRes] = await Promise.all([
      fetch(`/api/courses/${course.id}/exam-hub?hubType=${hubType}`, { cache: "no-store" }),
      fetch(`/api/courses/${course.id}/model-tests?hubType=${hubType}`, { cache: "no-store" }),
    ]);
    if (hubRes.ok) {
      const hData = await hubRes.json();
      if (hData.hub) {
        setHubState(hData.hub);
        setSelectedIds(
          hData.hub.selected_topic_ids.length > 0
            ? hData.hub.selected_topic_ids
            : topics.map((t) => t.id)
        );
      }
    }
    if (testRes.ok) {
      const tData = await testRes.json();
      setTests(tData.tests || []);
      setAttempts(tData.attempts || []);
      if (tData.tests?.length > 0 && !activeTestId) {
        setActiveTestId(tData.tests[0].id);
        setRemainingSecs((tData.tests[0].duration_minutes || meta.defaultMins) * 60);
      }
    }
  }, [course.id, hubType, topics, activeTestId, meta.defaultMins]);

  useEffect(() => {
    loadHubAndTests();
  }, [loadHubAndTests]);

  // Live countdown timer for Model Test Runner
  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setRemainingSecs((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  const scopeSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const scopedTopics = useMemo(
    () => topics.filter((t) => scopeSet.has(t.id)),
    [topics, scopeSet]
  );

  const scopedMaterials = useMemo(
    () => materials.filter((m) => !m.topic_id || scopeSet.has(m.topic_id)),
    [materials, scopeSet]
  );

  const scopedSlides = useMemo(
    () => scopedMaterials.filter((m) => m.kind === "slide" || m.kind === "handwritten_note"),
    [scopedMaterials]
  );

  const scopedQuestions = useMemo(() => {
    return questions.filter((q) => {
      const matchesEval = (q.eval_type || "term_final") === hubType;
      const matchesTopic = !q.topic_id || scopeSet.has(q.topic_id);
      return matchesEval && matchesTopic;
    });
  }, [questions, hubType, scopeSet]);

  const hubTopicGroups = useMemo(
    () => groupQuestionsByTopic(scopedQuestions, scopedTopics),
    [scopedQuestions, scopedTopics]
  );

  function toggleHubTopic(tid: number) {
    setCollapsedHubTopics((prev) => {
      const next = new Set(prev);
      if (next.has(tid)) next.delete(tid);
      else next.add(tid);
      return next;
    });
  }

  function toggleHubSol(qid: number) {
    setOpenHubSolIds((prev) => {
      const next = new Set(prev);
      if (next.has(qid)) next.delete(qid);
      else next.add(qid);
      return next;
    });
  }

  const scopedMistakes = useMemo(
    () => mistakes.filter((m) => !m.topic_id || scopeSet.has(m.topic_id)),
    [mistakes, scopeSet]
  );

  const scopedFormulas = useMemo(
    () => formulas.filter((f) => scopeSet.has(f.topic_id)),
    [formulas, scopeSet]
  );

  const rankedImportantTopics = useMemo(() => {
    return [...scopedTopics].sort((a, b) => b.priority_score - a.priority_score);
  }, [scopedTopics]);

  const patternStats = useMemo(() => {
    const totalMarks = scopedQuestions.reduce((s, q) => s + Number(q.marks || 0), 0);
    const byTopic = scopedTopics
      .map((t) => {
        const tQs = scopedQuestions.filter((q) => q.topic_id === t.id);
        const marks = tQs.reduce((s, q) => s + Number(q.marks || 0), 0);
        const share = totalMarks > 0 ? Math.round((marks / totalMarks) * 100) : 0;
        return { topic: t, count: tQs.length, marks, share };
      })
      .filter((x) => x.count > 0)
      .sort((a, b) => b.marks - a.marks);

    const diffCounts = {
      easy: scopedQuestions.filter((q) => q.difficulty === "easy").length,
      medium: scopedQuestions.filter((q) => q.difficulty === "medium").length,
      hard: scopedQuestions.filter((q) => q.difficulty === "hard").length,
    };

    return { totalMarks, byTopic, diffCounts };
  }, [scopedQuestions, scopedTopics]);

  const activeTest = tests.find((t) => t.id === activeTestId) || tests[0] || null;
  const activeTestAttempts = activeTest
    ? attempts.filter((a) => a.model_test_id === activeTest.id)
    : [];

  async function saveScope(nextIds: number[]) {
    setSelectedIds(nextIds);
    await fetch(`/api/courses/${course.id}/exam-hub`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hub_type: hubType, selected_topic_ids: nextIds }),
    });
  }

  function toggleTopicScope(tid: number) {
    const next = selectedIds.includes(tid)
      ? selectedIds.filter((id) => id !== tid)
      : [...selectedIds, tid];
    saveScope(next);
  }

  async function handleAddHubQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!qStatement.trim()) return;
    await fetch("/api/questions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        course_id: course.id,
        topic_id: qTopicId ? Number(qTopicId) : scopedTopics[0]?.id ?? null,
        eval_type: hubType,
        year: Number(qYear) || new Date().getFullYear(),
        source_course_code: course.code,
        section_set: hubType === "term_final" ? "Section A" : hubType.toUpperCase(),
        question_part: qPart.trim() || "Q1",
        marks: Number(qMarks) || 5,
        statement: qStatement.trim(),
        status: "unsolved",
      }),
    });
    setQStatement("");
    setShowAddQ(false);
    onRefresh();
  }

  async function updateQuestionStatus(id: number, status: QuestionStatus) {
    await fetch(`/api/questions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    onRefresh();
  }

  async function handleGenerateCheatSheet() {
    if (!geminiConfigured) {
      onOpenSettings();
      return;
    }
    setGeneratingCheat(true);
    setCheatError(null);
    try {
      const res = await fetch(`/api/courses/${course.id}/exam-hub/cheat-sheet`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hub_type: hubType,
          selected_topic_ids: selectedIds,
          selected_material_ids: selectedMaterialIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Cheat sheet generation failed");
      setHubState((prev) =>
        prev
          ? {
              ...prev,
              cheat_sheet_md: data.cheat_sheet_md,
              cheat_sheet_updated_at: data.cheat_sheet_updated_at,
            }
          : prev
      );
    } catch (err) {
      setCheatError(formatClientApiError(err, "Cheat sheet error"));
    } finally {
      setGeneratingCheat(false);
    }
  }

  function handleDownloadCheatSheet() {
    if (!hubState?.cheat_sheet_md) return;
    const blob = new Blob([hubState.cheat_sheet_md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${course.code.replace(/\s+/g, "_")}-${hubType}-cheat-sheet.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleCopyCheatSheet() {
    if (!hubState?.cheat_sheet_md) return;
    try {
      await navigator.clipboard.writeText(hubState.cheat_sheet_md);
      setCopiedCheat(true);
      setTimeout(() => setCopiedCheat(false), 1800);
    } catch {
      // Ignore
    }
  }

  async function handleGenerateModelTest() {
    if (!geminiConfigured) {
      onOpenSettings();
      return;
    }
    setGeneratingTest(true);
    setTestError(null);
    try {
      const res = await fetch(`/api/courses/${course.id}/model-tests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hub_type: hubType,
          selected_topic_ids: selectedIds,
          selected_material_ids: selectedMaterialIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Model test generation failed");
      const created: ModelTestRecord = data.test;
      setTests((prev) => [created, ...prev]);
      setActiveTestId(created.id);
      setRemainingSecs(created.duration_minutes * 60);
      setTimerRunning(false);
      setStudentAnswers({});
      setRevealedKeys(new Set());
      setSolutionFile(null);
      setActivePanel("model_test");
    } catch (err) {
      setTestError(formatClientApiError(err, "Could not generate model test"));
    } finally {
      setGeneratingTest(false);
    }
  }

  async function handleDeleteModelTest(testId: number) {
    await fetch(`/api/courses/${course.id}/model-tests/${testId}`, { method: "DELETE" });
    setTests((prev) => prev.filter((t) => t.id !== testId));
    if (activeTestId === testId) setActiveTestId(null);
  }

  async function handleSubmitAttempt() {
    if (!activeTest) return;
    if (!geminiConfigured) {
      onOpenSettings();
      return;
    }
    setGradingAttempt(true);
    setTestError(null);
    try {
      setTimerRunning(false);
      const elapsed = Math.max(0, activeTest.duration_minutes * 60 - remainingSecs);
      const fd = new FormData();
      fd.append("student_answers_json", JSON.stringify(studentAnswers));
      fd.append("time_spent_seconds", String(elapsed));
      fd.append("confidence", attemptConfidence);
      if (solutionFile) fd.append("solution_file", solutionFile);

      const res = await fetch(
        `/api/courses/${course.id}/model-tests/${activeTest.id}/attempt`,
        { method: "POST", body: fd }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Grading failed");
      setAttempts((prev) => [data.attempt, ...prev]);
      setSolutionFile(null);
    } catch (err) {
      setTestError(formatClientApiError(err, "Could not grade attempt"));
    } finally {
      setGradingAttempt(false);
    }
  }

  function formatTimer(secs: number) {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    return h > 0
      ? `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
      : `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  return (
    <div className="space-y-5">
      {/* Hub Banner & Scope Selector */}
      <div className="rounded-2xl border border-[#e5e0d8] bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center rounded-full bg-[#9b1c24]/10 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#9b1c24]">
              {meta.badge}
            </span>
            <h3 className="mt-1.5 text-lg font-bold text-[#14171f]">
              {course.code} — {meta.title}
            </h3>
            <p className="mt-0.5 text-xs text-[#525866]">{meta.desc}</p>
          </div>

          <button
            type="button"
            onClick={handleGenerateModelTest}
            disabled={generatingTest}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#9b1c24] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#78131a] disabled:opacity-50"
          >
            {generatingTest ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {generatingTest ? "Building Model Test..." : "Generate Sample Model Test"}
          </button>
        </div>

        {/* Target Syllabus Scope Picker */}
        <div className="border-t border-[#efeae2] pt-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#525866]">
              Target Syllabus Scope ({selectedIds.length}/{topics.length} topics selected)
            </span>
            <div className="flex items-center gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => saveScope(topics.map((t) => t.id))}
                className="font-semibold text-[#9b1c24] hover:underline"
              >
                Select All
              </button>
              <span className="text-[#c8c0b4]">·</span>
              <button
                type="button"
                onClick={() => saveScope([])}
                className="font-semibold text-[#525866] hover:underline"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {topics.map((t) => {
              const active = scopeSet.has(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => toggleTopicScope(t.id)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                    active
                      ? "border-[#14171f] bg-[#14171f] text-white"
                      : "border-[#e5e0d8] bg-[#faf9f6] text-[#525866] hover:border-[#c8c0b4]"
                  }`}
                >
                  {t.title}
                </button>
              );
            })}
          </div>
        </div>

        {/* Topic-Driven Resource Selector (Slides, Question Banks, Handwritten Notes, Senior Archive) */}
        <div className="border-t border-[#efeae2] pt-3">
          <TopicResourcePicker
            topics={topics}
            activeTopicIds={selectedIds}
            materials={materials}
            selectedMaterialIds={selectedMaterialIds}
            onChangeSelectedMaterialIds={setSelectedMaterialIds}
            includeSeniorArchive={includeSeniorArchiveInAi}
            onToggleSeniorArchive={onToggleSeniorInAi}
            formulasCount={scopedFormulas.length}
            compact
          />
        </div>
      </div>

      {/* 6 Organized Prep Panels + Model Test Runner Nav */}
      <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {[
          { id: "important", label: `1. Important Topics (${rankedImportantTopics.length})`, icon: Flame },
          { id: "resources", label: `2. Required Resources (${scopedMaterials.length})`, icon: FolderOpen },
          { id: "qbank", label: `3. Questions Bank (${scopedQuestions.length})`, icon: BookOpen },
          { id: "patterns", label: "4. Pattern Analysis", icon: BarChart3 },
          { id: "slides", label: `5. Scoped Slides (${scopedSlides.length})`, icon: FileText },
          { id: "cheat_sheet", label: "6. Exam-Night Cheat Sheet", icon: FileSpreadsheet },
          { id: "model_test", label: `Model Tests (${tests.length})`, icon: Clock },
        ].map((p) => {
          const Icon = p.icon;
          const active = activePanel === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setActivePanel(p.id as HubPanel)}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold transition ${
                active
                  ? "bg-[#14171f] text-white shadow-xs"
                  : "border border-[#e5e0d8] bg-white text-[#525866] hover:bg-[#f2efe9]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {p.label}
            </button>
          );
        })}
      </div>

      {/* PANEL 1: IMPORTANT TOPICS */}
      {activePanel === "important" && (
        <div className="overflow-hidden rounded-2xl border border-[#e5e0d8] bg-white shadow-xs">
          <div className="border-b border-[#e5e0d8] bg-[#faf9f6] px-5 py-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#525866]">
              Ranked Exam Priority (Weightage + Personal Solve Gap)
            </h4>
          </div>
          <div className="divide-y divide-[#efeae2]">
            {rankedImportantTopics.map((t, i) => {
              const stagesDone =
                t.stage_slide_reviewed +
                t.stage_note_added +
                t.stage_qbank_solved +
                t.stage_revision_ready;
              return (
                <div
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#14171f] font-mono text-[11px] font-bold text-white">
                      {i + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="font-bold text-[#14171f]">{t.title}</p>
                      <p className="mt-0.5 text-[11px] text-[#525866]">{t.description}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                    <span className="rounded bg-amber-50 px-2 py-0.5 font-semibold text-amber-900">
                      {t.total_marks}m
                    </span>
                    <span className="rounded bg-[#f2efe9] px-2 py-0.5 text-[#525866]">
                      Solve: {t.solve_rate}%
                    </span>
                    <span className="rounded bg-sky-50 px-2 py-0.5 text-sky-900">
                      Stages: {stagesDone}/4
                    </span>
                    <span className="rounded bg-[#9b1c24]/10 px-2 py-0.5 font-bold text-[#9b1c24]">
                      Priority {t.priority_score}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* PANEL 2: REQUIRED RESOURCES */}
      {activePanel === "resources" && (
        <div className="rounded-2xl border border-[#e5e0d8] bg-white p-5 shadow-xs space-y-3">
          <h4 className="text-sm font-bold text-[#14171f]">
            Required Resources for Selected Scope ({scopedMaterials.length} files ·{" "}
            {scopedFormulas.length} formulas)
          </h4>
          {scopedMaterials.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#dcd6cc] bg-[#faf9f6] p-8 text-center text-xs text-[#8c857b]">
              No slides, lab sheets, or reference PDFs linked to these topics yet. Upload them in the Material Vault tab.
            </p>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {scopedMaterials.map((m) => (
                <div
                  key={m.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-[#efeae2] bg-[#faf9f6] p-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-[#14171f]">{m.title}</p>
                    <p className="mt-0.5 text-[11px] text-[#525866]">
                      {m.kind.replace("_", " ")} {m.topic_title ? `· ${m.topic_title}` : "· Course-wide"}
                    </p>
                    {m.ai_summary && (
                      <p className="mt-1 line-clamp-2 text-[11px] text-[#8c857b]">{m.ai_summary}</p>
                    )}
                  </div>
                  <a
                    href={`/api/materials/${m.id}/file`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#dcd6cc] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#14171f]"
                  >
                    <ExternalLink className="h-3 w-3" /> Open
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PANEL 3: QUESTIONS BANK */}
      {activePanel === "qbank" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[#525866]">
              Showing <strong>{scopedQuestions.length}</strong>{" "}
              {hubType.replace("_", " ")} questions ·{" "}
              <strong>{scopedMistakes.filter((m) => m.status === "active").length}</strong> active
              mistakes in scope
            </p>
            <button
              type="button"
              onClick={() => setShowAddQ((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24] px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Add {hubType.replace("_", " ").toUpperCase()} Question
            </button>
          </div>

          {showAddQ && (
            <form
              onSubmit={handleAddHubQuestion}
              className="rounded-2xl border border-[#e5e0d8] bg-white p-4 space-y-2.5"
            >
              <div className="grid gap-2.5 sm:grid-cols-4">
                <select
                  value={qTopicId}
                  onChange={(e) => setQTopicId(e.target.value)}
                  className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs sm:col-span-2"
                >
                  <option value="">Map to Topic...</option>
                  {scopedTopics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  value={qYear}
                  onChange={(e) => setQYear(e.target.value)}
                  placeholder="Year"
                  className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs"
                />
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={qPart}
                    onChange={(e) => setQPart(e.target.value)}
                    placeholder="Q1(a)"
                    className="w-1/2 rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-2.5 py-2 text-xs"
                  />
                  <input
                    type="number"
                    value={qMarks}
                    onChange={(e) => setQMarks(e.target.value)}
                    placeholder="Marks"
                    className="w-1/2 rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-2.5 py-2 text-xs"
                  />
                </div>
              </div>
              <textarea
                rows={2}
                required
                value={qStatement}
                onChange={(e) => setQStatement(e.target.value)}
                placeholder={`Paste ${hubType.replace("_", " ")} question statement...`}
                className="w-full rounded-xl border border-[#dcd6cc] bg-[#faf9f6] p-2.5 text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddQ(false)}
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

          {scopedQuestions.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[#dcd6cc] bg-white p-10 text-center text-xs text-[#8c857b]">
              No {hubType.replace("_", " ")} questions logged for this scope yet. Add past questions above or run <strong>Extract Questions &amp; Solutions</strong> in Q-Bank &amp; Analytics!
            </p>
          ) : (
            <div className="space-y-3">
              {hubTopicGroups.map((group) => {
                const isCollapsed = collapsedHubTopics.has(group.topicId);
                return (
                  <div
                    key={group.topicId}
                    className="overflow-hidden rounded-2xl border border-[#e5e0d8] bg-white shadow-xs"
                  >
                    <button
                      type="button"
                      onClick={() => toggleHubTopic(group.topicId)}
                      className="flex w-full flex-wrap items-center justify-between gap-2 border-b border-[#efeae2] bg-[#faf9f6] px-4 py-3 text-left hover:bg-[#f2efe9]/60"
                    >
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        {isCollapsed ? (
                          <ChevronDown className="h-4 w-4 shrink-0 text-[#8c857b]" />
                        ) : (
                          <ChevronUp className="h-4 w-4 shrink-0 text-[#9b1c24]" />
                        )}
                        <span className="rounded-md bg-[#14171f]/8 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#525866]">
                          {group.moduleGroup}
                        </span>
                        <span className="text-xs font-bold text-[#14171f]">{group.topicTitle}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                        <span className="rounded-md bg-white border border-[#e5e0d8] px-2 py-0.5 font-semibold text-[#14171f]">
                          {group.questions.length} Qs · {group.totalMarks}m
                        </span>
                        <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-semibold text-emerald-800">
                          {group.solvedCount}/{group.questions.length} solved ({group.solveRate}%)
                        </span>
                      </div>
                    </button>

                    {!isCollapsed && (
                      <div className="divide-y divide-[#efeae2]">
                        {group.questions.map((q, qIdx) => {
                          const hasSol = Boolean(q.step_by_step_solution_md?.trim());
                          const isSolOpen = openHubSolIds.has(q.id);
                          return (
                            <div key={q.id} className="p-3.5 space-y-2">
                              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="rounded bg-[#9b1c24]/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#9b1c24]">
                                      #{qIdx + 1}
                                    </span>
                                    <span className="rounded bg-[#14171f] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                                      {q.year} · {q.section_set} · {q.question_part}
                                    </span>
                                    {q.source_scope === "senior_archive" && (
                                      <span className="rounded border border-amber-300 bg-amber-100 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-950">
                                        [Senior Archive]
                                      </span>
                                    )}
                                    <span className="rounded bg-[#f2efe9] px-2 py-0.5 font-mono text-[10px] font-semibold">
                                      {q.marks}m
                                    </span>
                                  </div>
                                  <div className="mt-1.5 text-xs text-[#14171f] leading-relaxed">
                                    <RichMathContent text={q.statement} inline />
                                  </div>
                                  <QuestionVisualsBlock question={q} compact />
                                </div>
                                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                                  {hasSol && (
                                    <button
                                      type="button"
                                      onClick={() => toggleHubSol(q.id)}
                                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition ${
                                        isSolOpen
                                          ? "border-emerald-700 bg-emerald-700 text-white"
                                          : "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                                      }`}
                                    >
                                      <BookOpenCheck className="h-3 w-3" />
                                      {isSolOpen ? "Hide Solution" : "Solution"}
                                    </button>
                                  )}
                                  <select
                                    value={q.status}
                                    onChange={(e) =>
                                      updateQuestionStatus(q.id, e.target.value as QuestionStatus)
                                    }
                                    className="rounded-lg border border-[#dcd6cc] bg-[#faf9f6] px-2.5 py-1 text-xs font-semibold"
                                  >
                                    <option value="unsolved">Unsolved</option>
                                    <option value="resolve_before_exam">Re-solve</option>
                                    <option value="solved">Solved</option>
                                  </select>
                                </div>
                              </div>

                              {isSolOpen && hasSol && (
                                <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 text-xs">
                                  <RichMathContent text={q.step_by_step_solution_md || ""} />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* PANEL 4: PREVIOUS QUESTION & PATTERN ANALYSIS */}
      {activePanel === "patterns" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-[#e5e0d8] bg-white p-5 shadow-xs space-y-3">
            <h4 className="text-sm font-bold text-[#14171f]">
              Topic Frequency & Marks Share ({patternStats.totalMarks}m logged)
            </h4>
            {patternStats.byTopic.length === 0 ? (
              <p className="text-xs text-[#8c857b]">
                Log past {hubType.replace("_", " ")} questions to see topic marks share and repetition patterns.
              </p>
            ) : (
              <div className="space-y-2.5">
                {patternStats.byTopic.map((row) => (
                  <div key={row.topic.id} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#14171f]">{row.topic.title}</span>
                      <span className="font-mono text-[11px] text-[#525866]">
                        {row.count} Qs · {row.marks}m ({row.share}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#f2efe9]">
                      <div
                        className="h-full rounded-full bg-[#9b1c24]"
                        style={{ width: `${row.share}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[#e5e0d8] bg-white p-5 shadow-xs space-y-3">
            <h4 className="text-sm font-bold text-[#14171f]">
              Difficulty Mix & Recurring Trap Patterns
            </h4>
            <div className="grid grid-cols-3 gap-2 text-center font-mono text-xs">
              <div className="rounded-xl bg-emerald-50 p-3">
                <p className="text-[10px] uppercase text-emerald-800">Easy</p>
                <p className="mt-1 text-lg font-bold text-emerald-900">
                  {patternStats.diffCounts.easy}
                </p>
              </div>
              <div className="rounded-xl bg-amber-50 p-3">
                <p className="text-[10px] uppercase text-amber-800">Medium</p>
                <p className="mt-1 text-lg font-bold text-amber-900">
                  {patternStats.diffCounts.medium}
                </p>
              </div>
              <div className="rounded-xl bg-rose-50 p-3">
                <p className="text-[10px] uppercase text-rose-800">Hard</p>
                <p className="mt-1 text-lg font-bold text-rose-900">
                  {patternStats.diffCounts.hard}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[#faf9f6] p-3 text-xs space-y-1.5">
              <p className="font-bold text-[#14171f]">Logged Mistake & Mutation Traps in Scope</p>
              {scopedMistakes.length === 0 ? (
                <p className="text-[#8c857b]">No Mistake Graveyard entries for these topics yet.</p>
              ) : (
                <ul className="list-disc space-y-1 pl-4 text-[#525866]">
                  {scopedMistakes.slice(0, 6).map((m) => (
                    <li key={m.id}>
                      <strong>[{m.mistake_type}]</strong> {m.what_went_wrong}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* PANEL 5: SCOPED SLIDES */}
      {activePanel === "slides" && (
        <div className="rounded-2xl border border-[#e5e0d8] bg-white p-5 shadow-xs space-y-3">
          <h4 className="text-sm font-bold text-[#14171f]">
            Scoped Teacher Slides & Handwritten Notes ({scopedSlides.length})
          </h4>
          {scopedSlides.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#dcd6cc] bg-[#faf9f6] p-8 text-center text-xs text-[#8c857b]">
              No lecture slides or handwritten notes linked to these topics yet.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {scopedSlides.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-col justify-between rounded-xl border border-[#e5e0d8] bg-[#faf9f6] p-3.5 text-xs"
                >
                  <div>
                    <p className="font-bold text-[#14171f]">{s.title}</p>
                    <p className="mt-0.5 text-[11px] text-[#525866]">
                      {s.lecture_number || s.kind} {s.topic_title ? `· ${s.topic_title}` : ""}
                    </p>
                    {s.ai_summary && (
                      <p className="mt-1.5 text-[11px] text-[#525866]">{s.ai_summary}</p>
                    )}
                  </div>
                  <div className="mt-3 flex justify-end">
                    <a
                      href={`/api/materials/${s.id}/file`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-[#14171f] px-3 py-1.5 text-[11px] font-semibold text-white"
                    >
                      <ExternalLink className="h-3 w-3" /> Open Slide / Note
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PANEL 6: EXAM-NIGHT FORMULA & CONCEPT CHEAT SHEET */}
      {activePanel === "cheat_sheet" && (
        <div className="rounded-2xl border border-[#e5e0d8] bg-white p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-[#14171f]">
                Exam-Night Formula & Concept Cheat Sheet (Markdown + LaTeX)
              </h4>
              <p className="text-xs text-[#525866]">
                Synthesizes your scope&apos;s Formula Vault ({scopedFormulas.length}), slide summaries, and Mistake Graveyard via Gemini 4 Hydrogen.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {hubState?.cheat_sheet_md && (
                <>
                  <button
                    type="button"
                    onClick={handleCopyCheatSheet}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#dcd6cc] px-3 py-2 text-xs font-semibold text-[#14171f] hover:bg-[#f2efe9]"
                  >
                    {copiedCheat ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedCheat ? "Copied" : "Copy MD"}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadCheatSheet}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#dcd6cc] px-3 py-2 text-xs font-semibold text-[#14171f] hover:bg-[#f2efe9]"
                  >
                    <Download className="h-3.5 w-3.5" /> Download .md
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleGenerateCheatSheet}
                disabled={generatingCheat}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#78131a] disabled:opacity-50"
              >
                {generatingCheat ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {generatingCheat ? "Generating Cheat Sheet..." : "Generate Cheat Sheet"}
              </button>
            </div>
          </div>

          {cheatError && <p className="text-xs text-rose-700">{cheatError}</p>}

          {hubState?.cheat_sheet_md ? (
            <div className="max-h-[540px] overflow-y-auto rounded-xl border border-[#efeae2] bg-[#faf9f6] p-4 text-xs leading-relaxed text-[#14171f]">
              <RichMathContent text={hubState.cheat_sheet_md} />
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-[#dcd6cc] bg-[#faf9f6] p-10 text-center text-xs text-[#8c857b]">
              Click <strong>Generate Cheat Sheet</strong> to build a print-ready Markdown+LaTeX exam-night reference for your selected scope.
            </p>
          )}
        </div>
      )}

      {/* SAMPLE MODEL TEST GENERATOR & TIMED RUNNER */}
      {activePanel === "model_test" && (
        <div className="space-y-4">
          {testError && (
            <p className="rounded-xl bg-rose-50 px-4 py-2.5 text-xs text-rose-800">{testError}</p>
          )}

          {tests.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {tests.map((t) => (
                <div
                  key={t.id}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                    activeTest?.id === t.id
                      ? "border-[#9b1c24] bg-[#9b1c24]/10 text-[#9b1c24]"
                      : "border-[#e5e0d8] bg-white text-[#525866]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTestId(t.id);
                      setRemainingSecs(t.duration_minutes * 60);
                      setTimerRunning(false);
                      setStudentAnswers({});
                      setRevealedKeys(new Set());
                    }}
                  >
                    {t.title} ({t.duration_minutes}m · {t.total_marks}m)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteModelTest(t.id)}
                    className="ml-1 text-[#8c857b] hover:text-rose-700"
                    title="Delete model test"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {!activeTest ? (
            <div className="rounded-2xl border border-dashed border-[#dcd6cc] bg-white p-10 text-center">
              <Clock className="mx-auto h-7 w-7 text-[#b8b0a2]" />
              <p className="mt-2 text-sm font-semibold text-[#14171f]">
                No sample {hubType.replace("_", " ")} model tests generated yet
              </p>
              <p className="mt-1 text-xs text-[#525866]">
                Click <strong>Generate Sample Model Test</strong> above to create a timed BUET-style exam grounded in your slides and weak topics.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Sticky Timer Bar */}
              <div className="sticky top-2 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#14171f]/15 bg-[#14171f] px-4 py-3 text-white shadow-md">
                <div>
                  <p className="text-xs font-bold">{activeTest.title}</p>
                  <p className="text-[11px] text-slate-300">
                    {activeTest.total_marks} Marks · {activeTest.test.instructions}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-xl px-3 py-1.5 font-mono text-base font-bold ${
                      remainingSecs < 300 ? "bg-rose-600" : "bg-white/15"
                    }`}
                  >
                    {formatTimer(remainingSecs)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTimerRunning((r) => !r)}
                    className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-[#14171f]"
                  >
                    {timerRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    {timerRunning ? "Pause" : "Start"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTimerRunning(false);
                      setRemainingSecs(activeTest.duration_minutes * 60);
                    }}
                    className="rounded-xl bg-white/15 p-1.5 hover:bg-white/25"
                    title="Reset timer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Exam Sections & Questions */}
              {activeTest.test.sections.map((sec, sIdx) => (
                <div
                  key={sIdx}
                  className="rounded-2xl border border-[#e5e0d8] bg-white p-5 shadow-xs space-y-4"
                >
                  <div className="border-b border-[#efeae2] pb-2">
                    <h4 className="text-sm font-bold text-[#14171f]">{sec.name}</h4>
                    <p className="text-xs text-[#525866]">{sec.description}</p>
                  </div>

                  <div className="space-y-4">
                    {sec.questions.map((q) => {
                      const keyShown = revealedKeys.has(q.id);
                      return (
                        <div
                          key={q.id}
                          className="rounded-xl border border-[#efeae2] bg-[#faf9f6] p-4 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded bg-[#14171f] px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                                {q.question_part}
                              </span>
                              <span className="rounded bg-amber-100 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-900">
                                {q.marks} marks
                              </span>
                              <span className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-[#525866]">
                                {q.question_type}
                              </span>
                              <span className="text-[11px] font-semibold text-[#9b1c24]">
                                {q.topic_title}
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                setRevealedKeys((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(q.id)) next.delete(q.id);
                                  else next.add(q.id);
                                  return next;
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-[#dcd6cc] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#14171f]"
                            >
                              {keyShown ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                              {keyShown ? "Hide Key" : "Reveal Answer Key"}
                            </button>
                          </div>

                          <div className="text-xs leading-relaxed text-[#14171f]">
                            <RichMathContent text={q.prompt} />
                          </div>

                          <textarea
                            rows={3}
                            value={studentAnswers[q.id] || ""}
                            onChange={(e) =>
                              setStudentAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                            }
                            placeholder="Type your solution / trace / answer here (or upload handwritten photo below)..."
                            className="w-full rounded-xl border border-[#dcd6cc] bg-white p-2.5 text-xs focus:border-[#9b1c24] focus:outline-none"
                          />

                          {keyShown && (
                            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs space-y-1.5">
                              <p className="font-bold text-emerald-950">Step-by-Step Answer Key</p>
                              <ol className="list-decimal space-y-1 pl-4 text-emerald-950">
                                {q.answer_key_steps.map((step, i) => (
                                  <li key={i}>
                                    <RichMathContent text={step} inline />
                                  </li>
                                ))}
                              </ol>
                              <div className="pt-1 font-semibold text-emerald-900">
                                Final Answer: <RichMathContent text={q.final_answer} inline />
                              </div>
                              <p className="text-[11px] text-emerald-800">
                                Rubric: {q.marking_rubric}
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}

              {/* Optional Handwritten / Code Solution Photo + Gemini 4 Hydrogen Grading */}
              <div className="rounded-2xl border border-[#e5e0d8] bg-white p-5 shadow-xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-bold text-[#14171f]">
                      Submit Attempt for Gemini 4 Hydrogen Feedback
                    </h4>
                    <p className="text-xs text-[#525866]">
                      Grades your typed answers and/or an uploaded handwritten script or code screenshot (saved locally to `./data/uploads/`).
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center gap-1 rounded-xl border border-[#dcd6cc] bg-[#faf9f6] p-1">
                      <span className="px-1.5 text-[10px] font-bold uppercase text-[#8c857b]">
                        Confidence:
                      </span>
                      {(
                        [
                          { id: "guessing", label: "Guessing" },
                          { id: "unsure", label: "Unsure" },
                          { id: "confident", label: "Confident" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setAttemptConfidence(opt.id)}
                          className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                            attemptConfidence === opt.id
                              ? opt.id === "confident"
                                ? "bg-[#9b1c24] text-white"
                                : "bg-[#14171f] text-white"
                              : "text-[#525866] hover:bg-white"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs font-semibold text-[#14171f] hover:bg-[#f2efe9]">
                      <Camera className="h-3.5 w-3.5 text-[#9b1c24]" />
                      <span className="max-w-44 truncate">
                        {solutionFile ? solutionFile.name : "Attach Solution Photo/PDF"}
                      </span>
                      <input
                        type="file"
                        accept=".pdf,image/*"
                        className="hidden"
                        onChange={(e) => setSolutionFile(e.target.files?.[0] || null)}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={handleSubmitAttempt}
                      disabled={gradingAttempt}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#78131a] disabled:opacity-50"
                    >
                      {gradingAttempt ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      {gradingAttempt ? "Grading Script..." : "Grade with Gemini 4 Hydrogen"}
                    </button>
                  </div>
                </div>

                {/* Attempt History & Feedback */}
                {activeTestAttempts.length > 0 && (
                  <div className="space-y-3 border-t border-[#efeae2] pt-3">
                    {activeTestAttempts.map((att) => {
                      const totalM = att.ai_feedback?.total_marks ?? activeTest.total_marks ?? 1;
                      const pct = Math.round(((att.score_obtained ?? 0) / Math.max(1, totalM)) * 100);
                      const isTrap = att.confidence === "confident" && pct < 60;
                      return (
                        <div
                          key={att.id}
                          className={`rounded-xl border p-4 space-y-2.5 text-xs ${
                            isTrap
                              ? "border-rose-300 bg-rose-50/70"
                              : "border-[#e5e0d8] bg-[#faf9f6]"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-[#14171f]">
                                Attempt · {Math.round(att.time_spent_seconds / 60)} min spent
                              </span>
                              {att.confidence && (
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                    isTrap
                                      ? "bg-rose-200 text-rose-900"
                                      : "bg-white border border-[#e5e0d8] text-[#525866]"
                                  }`}
                                >
                                  {isTrap
                                    ? `Calibration Trap: Confident (${pct}%)`
                                    : `Confidence: ${att.confidence}`}
                                </span>
                              )}
                            </div>
                            <span className="rounded-lg bg-[#14171f] px-3 py-1 font-mono text-xs font-bold text-white">
                              {att.score_obtained ?? 0} / {totalM} ({pct}%)
                            </span>
                          </div>
                          {att.ai_feedback && (
                            <>
                              <p className="text-[#14171f]">{att.ai_feedback.overall_feedback}</p>
                              <div className="space-y-1.5">
                                {att.ai_feedback.question_reviews.map((qr, i) => (
                                  <div
                                    key={i}
                                    className="rounded-lg border border-[#e5e0d8] bg-white p-2.5"
                                  >
                                    <div className="flex items-center justify-between font-semibold">
                                      <span>
                                        {qr.question_ref} —{" "}
                                        <span className="uppercase">{qr.verdict}</span>
                                      </span>
                                      <span className="font-mono">
                                        {qr.marks_awarded}/{qr.max_marks}
                                      </span>
                                    </div>
                                    <p className="mt-1 text-[#525866]">{qr.feedback}</p>
                                    {qr.key_correction && (
                                      <p className="mt-0.5 text-rose-800">
                                        <strong>Correction:</strong> {qr.key_correction}
                                      </p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
