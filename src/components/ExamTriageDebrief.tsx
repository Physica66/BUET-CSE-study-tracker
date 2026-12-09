"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Flame,
  Loader2,
  Mic,
  Plus,
  RotateCcw,
  Skull,
  Sparkles,
  Trash2,
} from "lucide-react";
import { formatClientApiError } from "@/lib/gemini-errors";
import type {
  AiVivaPrompt,
  Course,
  EvalType,
  MistakeEntry,
  MistakeType,
  PostEvalDebrief,
  QuestionSolveLog,
  RecallCard,
  SessionalItem,
  TermFinalQuestion,
  TopicAnalytics,
} from "@/lib/types";

interface ExamTriageDebriefProps {
  course: Course;
  topics: TopicAnalytics[];
  questions: TermFinalQuestion[];
  mistakes: MistakeEntry[];
  debriefs: PostEvalDebrief[];
  recallCards: RecallCard[];
  sessionals: SessionalItem[];
  solveLogs?: QuestionSolveLog[];
  geminiConfigured: boolean;
  onRefresh: () => void;
  onOpenSettings: () => void;
}

const MISTAKE_LABELS: Record<MistakeType, string> = {
  conceptual: "Conceptual Gap",
  sign_algebra: "Sign / Algebra Slip",
  edge_case: "Missed Edge Case",
  complexity_proof: "Complexity / Proof Gap",
  memory_pointer: "Pointer / Memory Bug",
  silly_slip: "Exam Pressure Slip",
};

const EVAL_LABELS: Record<EvalType, string> = {
  ct: "Class Test (CT)",
  lab_online: "Lab Online",
  lab_viva: "Lab Viva",
  midterm: "Midterm",
  term_final: "Term Final",
  quiz: "Quiz",
};

export function ExamTriageDebrief({
  course,
  topics,
  questions,
  mistakes,
  debriefs,
  recallCards,
  sessionals,
  solveLogs = [],
  geminiConfigured,
  onRefresh,
  onOpenSettings,
}: ExamTriageDebriefProps) {
  const [section, setSection] = useState<"triage" | "debrief">("triage");

  // Mistake form
  const [showAddMistake, setShowAddMistake] = useState(false);
  const [mTopicId, setMTopicId] = useState("");
  const [mSource, setMSource] = useState("");
  const [mType, setMType] = useState<MistakeType>("conceptual");
  const [mWrong, setMWrong] = useState("");
  const [mFix, setMFix] = useState("");
  const [mRule, setMRule] = useState("");

  // Viva triage AI state
  const [loadingViva, setLoadingViva] = useState(false);
  const [vivaPrompts, setVivaPrompts] = useState<AiVivaPrompt[]>([]);
  const [vivaError, setVivaError] = useState<string | null>(null);
  const [openVivaIdx, setOpenVivaIdx] = useState<number | null>(null);

  // Debrief form
  const [showAddDebrief, setShowAddDebrief] = useState(false);
  const [dType, setDType] = useState<EvalType>("ct");
  const [dTitle, setDTitle] = useState("");
  const [dDate, setDDate] = useState(new Date().toLocaleDateString("en-CA"));
  const [dScoreObt, setDScoreObt] = useState("");
  const [dScoreTot, setDScoreTot] = useState("20");
  const [dSurprises, setDSurprises] = useState("");
  const [dTimeTraps, setDTimeTraps] = useState("");
  const [dFollowup, setDFollowup] = useState("");
  const [dAction, setDAction] = useState("");

  const nowSqliteUtc = new Date().toISOString().replace("T", " ").slice(0, 19);

  const calibrationTraps = useMemo(
    () => solveLogs.filter((l) => l.confidence === "confident" && l.outcome !== "clean"),
    [solveLogs]
  );

  const highRoiUnsolved = useMemo(() => {
    return questions
      .filter((q) => q.status !== "solved")
      .sort((a, b) => Number(b.marks) - Number(a.marks) || b.year - a.year)
      .slice(0, 8);
  }, [questions]);

  const activeMistakes = useMemo(
    () => mistakes.filter((m) => m.status === "active"),
    [mistakes]
  );
  const masteredMistakes = useMemo(
    () => mistakes.filter((m) => m.status === "mastered"),
    [mistakes]
  );

  const shakyRecallCards = useMemo(
    () =>
      recallCards
        .filter(
          (c) =>
            c.last_rating === "again" ||
            c.last_rating === "hard" ||
            c.next_review_at <= nowSqliteUtc
        )
        .slice(0, 6),
    [recallCards, nowSqliteUtc]
  );

  const shakyFeynmanTopics = useMemo(
    () =>
      topics
        .filter((t) => t.latest_feynman_score !== null && t.latest_feynman_score < 75)
        .sort((a, b) => (a.latest_feynman_score ?? 0) - (b.latest_feynman_score ?? 0)),
    [topics]
  );

  async function handleAddMistake(e: React.FormEvent) {
    e.preventDefault();
    if (!mWrong.trim()) return;
    await fetch(`/api/courses/${course.id}/mistakes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        topic_id: mTopicId ? Number(mTopicId) : null,
        source_label: mSource.trim() || "Practice / CT",
        mistake_type: mType,
        what_went_wrong: mWrong.trim(),
        correct_fix: mFix.trim(),
        prevention_rule: mRule.trim(),
      }),
    });
    setMSource("");
    setMWrong("");
    setMFix("");
    setMRule("");
    setShowAddMistake(false);
    onRefresh();
  }

  async function handleReviewMistake(id: number) {
    await fetch(`/api/mistakes/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reviewed: true }),
    });
    onRefresh();
  }

  async function handleToggleMistakeStatus(m: MistakeEntry) {
    await fetch(`/api/mistakes/${m.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: m.status === "active" ? "mastered" : "active" }),
    });
    onRefresh();
  }

  async function handleDeleteMistake(id: number) {
    await fetch(`/api/mistakes/${id}`, { method: "DELETE" });
    onRefresh();
  }

  async function handleQuickSolveQuestion(id: number) {
    await fetch(`/api/questions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "solved" }),
    });
    onRefresh();
  }

  async function handleGenerateVivaPrompts() {
    if (!geminiConfigured) {
      onOpenSettings();
      return;
    }
    setLoadingViva(true);
    setVivaError(null);
    try {
      const res = await fetch(`/api/courses/${course.id}/viva-triage`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate viva prompts");
      setVivaPrompts(data.prompts || []);
      setOpenVivaIdx(null);
    } catch (err) {
      setVivaError(formatClientApiError(err, "Viva triage error"));
    } finally {
      setLoadingViva(false);
    }
  }

  async function handleAddDebrief(e: React.FormEvent) {
    e.preventDefault();
    if (!dTitle.trim()) return;
    await fetch(`/api/courses/${course.id}/debriefs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eval_type: dType,
        title: dTitle.trim(),
        eval_date: dDate,
        score_obtained: dScoreObt,
        score_total: dScoreTot,
        surprises: dSurprises.trim(),
        time_traps: dTimeTraps.trim(),
        followup_topics: dFollowup.trim(),
        action_plan: dAction.trim(),
      }),
    });
    setDTitle("");
    setDScoreObt("");
    setDSurprises("");
    setDTimeTraps("");
    setDFollowup("");
    setDAction("");
    setShowAddDebrief(false);
    onRefresh();
  }

  async function handleDeleteDebrief(id: number) {
    await fetch(`/api/debriefs/${id}`, { method: "DELETE" });
    onRefresh();
  }

  return (
    <div className="space-y-6">
      {/* Sub-mode Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 rounded-xl border border-[#e5e0d8] bg-white p-1">
          <button
            type="button"
            onClick={() => setSection("triage")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              section === "triage"
                ? "bg-[#14171f] text-white"
                : "text-[#525866] hover:bg-[#f2efe9]"
            }`}
          >
            <Flame className="h-3.5 w-3.5" /> Exam / Viva Triage & Graveyard (
            {highRoiUnsolved.length + activeMistakes.length})
          </button>
          <button
            type="button"
            onClick={() => setSection("debrief")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              section === "debrief"
                ? "bg-[#14171f] text-white"
                : "text-[#525866] hover:bg-[#f2efe9]"
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5" /> Post-CT / Lab / Viva Debriefs (
            {debriefs.length})
          </button>
        </div>
      </div>

      {section === "triage" ? (
        <div className="space-y-6">
          {/* 0. CONFIDENT BUT INCORRECT — CALIBRATION TRAPS */}
          {calibrationTraps.length > 0 && (
            <section className="rounded-2xl border border-rose-200 bg-rose-50/80 p-5 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-bold text-rose-950">
                    <AlertTriangle className="h-4 w-4 text-rose-700" />
                    Confident but Incorrect — Calibration Traps ({calibrationTraps.length})
                  </h3>
                  <p className="text-xs text-rose-900/80">
                    Questions where you felt &ldquo;Confident&rdquo; but needed a hint or got stuck. Fixing these yields the fastest exam-score recovery.
                  </p>
                </div>
                <span className="rounded-full bg-rose-200/80 px-2.5 py-0.5 font-mono text-[11px] font-bold text-rose-900">
                  Fix First
                </span>
              </div>

              <div className="space-y-2">
                {calibrationTraps.slice(0, 8).map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200/80 bg-white px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-[#14171f] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                          {log.question_part || `Question #${log.question_id}`}
                        </span>
                        {log.topic_title && (
                          <span className="rounded bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-800">
                            {log.topic_title}
                          </span>
                        )}
                        <span className="rounded bg-rose-100 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-rose-800">
                          Confident → {log.outcome}
                        </span>
                        {log.awarded_marks !== null && log.max_marks !== null && (
                          <span className="font-mono text-[11px] font-semibold text-[#525866]">
                            {log.awarded_marks}/{log.max_marks}m
                          </span>
                        )}
                      </div>
                      {log.question_statement && (
                        <p className="mt-1 line-clamp-1 text-[#525866]">{log.question_statement}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 1. HIGH-ROI UNSOLVED TERM FINAL QUESTIONS */}
          <section className="rounded-2xl border border-[#e5e0d8] bg-white p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#14171f]">
                  <AlertTriangle className="h-4 w-4 text-rose-600" />
                  High-ROI Unsolved Term Final Questions
                </h3>
                <p className="text-xs text-[#525866]">
                  Sorted by marks weightage so you hit the highest-value gaps first before the exam.
                </p>
              </div>
              <span className="rounded-full bg-rose-50 px-2.5 py-0.5 font-mono text-xs font-bold text-rose-700">
                {highRoiUnsolved.reduce((s, q) => s + Number(q.marks || 0), 0)}m at stake
              </span>
            </div>

            {highRoiUnsolved.length === 0 ? (
              <p className="rounded-xl bg-emerald-50/70 px-4 py-3 text-xs font-medium text-emerald-800">
                No unsolved Term Final questions remaining for {course.code}.
              </p>
            ) : (
              <div className="space-y-2">
                {highRoiUnsolved.map((q) => (
                  <div
                    key={q.id}
                    className="flex flex-col gap-2 rounded-xl border border-[#efeae2] bg-[#faf9f6] p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-[#14171f] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                          {q.year} · {q.question_part}
                        </span>
                        <span className="rounded bg-rose-100 px-2 py-0.5 font-mono text-[10px] font-bold text-rose-800">
                          {q.marks}m
                        </span>
                        {q.topic_title && (
                          <span className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-[#9b1c24]">
                            {q.topic_title}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-xs text-[#14171f] line-clamp-2">{q.statement}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleQuickSolveQuestion(q.id)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Mark Solved
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 2. MISTAKE GRAVEYARD */}
          <section className="rounded-2xl border border-[#e5e0d8] bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#14171f]">
                  <Skull className="h-4 w-4 text-[#9b1c24]" />
                  Mistake Graveyard ({activeMistakes.length} active · {masteredMistakes.length}{" "}
                  buried)
                </h3>
                <p className="text-xs text-[#525866]">
                  Log every sign error, wrong base case, pointer bug, or CT trap so you never repeat it in the Term Final.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddMistake((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#78131a]"
              >
                <Plus className="h-3.5 w-3.5" /> Log Mistake
              </button>
            </div>

            {showAddMistake && (
              <form
                onSubmit={handleAddMistake}
                className="rounded-xl border border-[#e5e0d8] bg-[#faf9f6] p-4 space-y-3"
              >
                <div className="grid gap-2.5 sm:grid-cols-3">
                  <select
                    value={mTopicId}
                    onChange={(e) => setMTopicId(e.target.value)}
                    className="rounded-xl border border-[#dcd6cc] bg-white px-3 py-2 text-xs"
                  >
                    <option value="">Linked Syllabus Topic (optional)</option>
                    {topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                  <select
                    value={mType}
                    onChange={(e) => setMType(e.target.value as MistakeType)}
                    className="rounded-xl border border-[#dcd6cc] bg-white px-3 py-2 text-xs"
                  >
                    {Object.entries(MISTAKE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={mSource}
                    onChange={(e) => setMSource(e.target.value)}
                    placeholder="Source (e.g. CT 1, TF 2023 Q6a, Online 2)"
                    className="rounded-xl border border-[#dcd6cc] bg-white px-3 py-2 text-xs"
                  />
                </div>

                <textarea
                  rows={2}
                  required
                  value={mWrong}
                  onChange={(e) => setMWrong(e.target.value)}
                  placeholder="What went wrong? (e.g. 'Forgot virtual destructor in C++ base class causing memory leak')"
                  className="w-full rounded-xl border border-[#dcd6cc] bg-white p-2.5 text-xs"
                />

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    value={mFix}
                    onChange={(e) => setMFix(e.target.value)}
                    placeholder="Correct fix / right step..."
                    className="rounded-xl border border-[#dcd6cc] bg-white px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    value={mRule}
                    onChange={(e) => setMRule(e.target.value)}
                    placeholder="Never-again prevention rule..."
                    className="rounded-xl border border-[#dcd6cc] bg-white px-3 py-2 text-xs"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddMistake(false)}
                    className="rounded-xl border border-[#dcd6cc] bg-white px-3 py-1.5 text-xs font-semibold text-[#525866]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-[#14171f] px-4 py-1.5 text-xs font-semibold text-white"
                  >
                    Save to Graveyard
                  </button>
                </div>
              </form>
            )}

            {mistakes.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#dcd6cc] bg-[#faf9f6] p-6 text-center text-xs text-[#8c857b]">
                No mistakes logged for {course.code} yet. Log tricky errors from CTs, past Term Finals, or Lab Onlines here.
              </p>
            ) : (
              <div className="space-y-2.5">
                {mistakes.map((m) => {
                  const isOverdue =
                    m.status === "active" &&
                    m.next_review_at &&
                    m.next_review_at <= nowSqliteUtc;
                  return (
                    <div
                      key={m.id}
                      className={`rounded-xl border p-3.5 ${
                        m.status === "mastered"
                          ? "border-emerald-200/80 bg-emerald-50/30 opacity-75"
                          : isOverdue
                          ? "border-rose-200 bg-rose-50/30"
                          : "border-[#e5e0d8] bg-white"
                      }`}
                    >
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-[#14171f] px-2 py-0.5 text-[10px] font-bold text-white">
                              {MISTAKE_LABELS[m.mistake_type]}
                            </span>
                            {m.source_label && (
                              <span className="rounded bg-[#f2efe9] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#525866]">
                                {m.source_label}
                              </span>
                            )}
                            {m.topic_title && (
                              <span className="rounded bg-[#9b1c24]/10 px-2 py-0.5 text-[10px] font-semibold text-[#9b1c24]">
                                {m.topic_title}
                              </span>
                            )}
                            {isOverdue && (
                              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                                Due for Review
                              </span>
                            )}
                            <span className="font-mono text-[10px] text-[#8c857b]">
                              Reviewed ×{m.review_count}
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs font-semibold text-[#14171f]">
                            {m.what_went_wrong}
                          </p>
                          {m.correct_fix && (
                            <p className="mt-1 text-xs text-emerald-900">
                              <strong>Fix:</strong> {m.correct_fix}
                            </p>
                          )}
                          {m.prevention_rule && (
                            <p className="mt-0.5 text-xs text-[#525866]">
                              <strong>Rule:</strong> {m.prevention_rule}
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {m.status === "active" && (
                            <button
                              type="button"
                              onClick={() => handleReviewMistake(m.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#dcd6cc] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#14171f] hover:bg-[#f2efe9]"
                            >
                              <RotateCcw className="h-3 w-3" /> Reviewed
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleToggleMistakeStatus(m)}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                              m.status === "active"
                                ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {m.status === "active" ? "Bury (Mastered)" : "Re-open"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteMistake(m.id)}
                            className="rounded-lg p-1 text-[#8c857b] hover:bg-rose-50 hover:text-rose-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 3. SHAKY VIVA PROMPTS, FEYNMAN GAPS & DUE RECALL */}
          <section className="rounded-2xl border border-[#e5e0d8] bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#14171f]">
                  <Mic className="h-4 w-4 text-[#9b1c24]" />
                  Shaky Lab / Viva Prompts & Weak Conceptual Spots
                </h3>
                <p className="text-xs text-[#525866]">
                  Combines low-score Feynman topics, due/hard recall cards, and Gemini 4 Hydrogen oral examiner trap questions.
                </p>
              </div>
              <button
                type="button"
                onClick={handleGenerateVivaPrompts}
                disabled={loadingViva}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#14171f] px-3.5 py-2 text-xs font-semibold text-white hover:bg-black disabled:opacity-50"
              >
                {loadingViva ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {loadingViva ? "Generating..." : "Generate Viva Prompts (Gemini 4 Hydrogen)"}
              </button>
            </div>

            {vivaError && <p className="text-xs text-rose-700">{vivaError}</p>}

            {(shakyFeynmanTopics.length > 0 || shakyRecallCards.length > 0 || sessionals.length > 0) && (
              <div className="grid gap-3 md:grid-cols-2">
                {shakyFeynmanTopics.length > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 text-xs">
                    <p className="font-bold text-amber-950">Shaky Feynman Topics (&lt;75%)</p>
                    <ul className="mt-1.5 space-y-1">
                      {shakyFeynmanTopics.map((t) => (
                        <li key={t.id} className="flex items-center justify-between">
                          <span className="text-[#14171f]">{t.title}</span>
                          <span className="font-mono font-bold text-rose-700">
                            {t.latest_feynman_score}%
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {shakyRecallCards.length > 0 && (
                  <div className="rounded-xl border border-[#e5e0d8] bg-[#faf9f6] p-3.5 text-xs">
                    <p className="font-bold text-[#14171f]">
                      Due / Hard Active-Recall Prompts ({shakyRecallCards.length})
                    </p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#525866]">
                      {shakyRecallCards.map((c) => (
                        <li key={c.id}>{c.front}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {vivaPrompts.length > 0 && (
              <div className="space-y-2.5">
                {vivaPrompts.map((vp, idx) => {
                  const open = openVivaIdx === idx;
                  return (
                    <div
                      key={idx}
                      className="rounded-xl border border-[#e5e0d8] bg-[#faf9f6] p-3.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="rounded bg-[#9b1c24]/10 px-2 py-0.5 text-[10px] font-bold text-[#9b1c24]">
                              {vp.topic}
                            </span>
                            <span className="rounded bg-white px-2 py-0.5 text-[10px] uppercase text-[#525866]">
                              {vp.difficulty}
                            </span>
                          </div>
                          <p className="mt-1.5 text-sm font-semibold text-[#14171f]">{vp.prompt}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setOpenVivaIdx(open ? null : idx)}
                          className="shrink-0 rounded-lg border border-[#dcd6cc] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#14171f]"
                        >
                          {open ? "Hide" : "Model Answer"}
                        </button>
                      </div>

                      {open && (
                        <div className="mt-2.5 space-y-2 border-t border-[#e5e0d8] pt-2.5">
                          <ul className="list-disc space-y-1 pl-4 text-[#14171f]">
                            {vp.key_answer_points.map((pt, i) => (
                              <li key={i}>{pt}</li>
                            ))}
                          </ul>
                          <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-amber-950">
                            <strong>Examiner Follow-up Trap:</strong> {vp.examiner_follow_up}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        /* POST-CT / LAB / VIVA DEBRIEF LOG */
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e5e0d8] bg-white p-5 shadow-xs">
            <div>
              <h3 className="text-sm font-bold text-[#14171f]">
                Post-CT / Lab / Viva Debrief Log ({course.code})
              </h3>
              <p className="mt-0.5 text-xs text-[#525866]">
                Capture surprises, time traps, and follow-up topics right after an evaluation while memory is fresh.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddDebrief((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#78131a]"
            >
              <Plus className="h-3.5 w-3.5" /> Log Post-Eval Debrief
            </button>
          </div>

          {showAddDebrief && (
            <form
              onSubmit={handleAddDebrief}
              className="rounded-2xl border border-[#e5e0d8] bg-white p-5 shadow-xs space-y-3"
            >
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <select
                  value={dType}
                  onChange={(e) => setDType(e.target.value as EvalType)}
                  className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs"
                >
                  {Object.entries(EVAL_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={dTitle}
                  onChange={(e) => setDTitle(e.target.value)}
                  placeholder="Title (e.g. CT 2 — Trees & Heaps)"
                  className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs lg:col-span-2"
                />
                <input
                  type="date"
                  value={dDate}
                  onChange={(e) => setDDate(e.target.value)}
                  className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs"
                />
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="0.5"
                    value={dScoreObt}
                    onChange={(e) => setDScoreObt(e.target.value)}
                    placeholder="Score"
                    className="w-full rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-2.5 py-2 text-xs"
                  />
                  <span className="text-xs text-[#8c857b]">/</span>
                  <input
                    type="number"
                    step="0.5"
                    value={dScoreTot}
                    onChange={(e) => setDScoreTot(e.target.value)}
                    placeholder="Total"
                    className="w-full rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-2.5 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <textarea
                  rows={2}
                  value={dSurprises}
                  onChange={(e) => setDSurprises(e.target.value)}
                  placeholder="Surprises / unexpected twists (e.g. 'Asked proof from slide footnote instead of standard trace')"
                  className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] p-2.5 text-xs"
                />
                <textarea
                  rows={2}
                  value={dTimeTraps}
                  onChange={(e) => setDTimeTraps(e.target.value)}
                  placeholder="Time traps (e.g. 'Spent 12 mins debugging off-by-one in heapify index')"
                  className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] p-2.5 text-xs"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  value={dFollowup}
                  onChange={(e) => setDFollowup(e.target.value)}
                  placeholder="Follow-up topics to re-study..."
                  className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={dAction}
                  onChange={(e) => setDAction(e.target.value)}
                  placeholder="Concrete action plan before Term Final..."
                  className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddDebrief(false)}
                  className="rounded-xl border border-[#dcd6cc] px-3 py-1.5 text-xs font-semibold text-[#525866]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#14171f] px-4 py-1.5 text-xs font-semibold text-white"
                >
                  Save Debrief
                </button>
              </div>
            </form>
          )}

          {debriefs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#dcd6cc] bg-white p-10 text-center">
              <ClipboardList className="mx-auto h-7 w-7 text-[#b8b0a2]" />
              <p className="mt-2 text-sm font-semibold text-[#14171f]">
                No Post-Eval Debriefs logged yet
              </p>
              <p className="mt-1 text-xs text-[#525866]">
                After each CT, lab online, or viva, spend 2 minutes logging surprises and time traps here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {debriefs.map((d) => (
                <div
                  key={d.id}
                  className="rounded-2xl border border-[#e5e0d8] bg-white p-4 shadow-xs space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-[#14171f] px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                        {EVAL_LABELS[d.eval_type]}
                      </span>
                      <h4 className="text-sm font-bold text-[#14171f]">{d.title}</h4>
                      <span className="font-mono text-xs text-[#8c857b]">{d.eval_date}</span>
                      {d.score_obtained !== null && (
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-xs font-bold text-emerald-800">
                          {d.score_obtained}
                          {d.score_total ? ` / ${d.score_total}` : ""}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteDebrief(d.id)}
                      className="rounded-lg p-1 text-[#8c857b] hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid gap-2.5 text-xs sm:grid-cols-2">
                    {d.surprises && (
                      <div className="rounded-xl bg-amber-50/70 p-2.5">
                        <p className="font-bold text-amber-900">Surprises</p>
                        <p className="mt-0.5 text-[#14171f]">{d.surprises}</p>
                      </div>
                    )}
                    {d.time_traps && (
                      <div className="rounded-xl bg-rose-50/70 p-2.5">
                        <p className="font-bold text-rose-900">Time Traps</p>
                        <p className="mt-0.5 text-[#14171f]">{d.time_traps}</p>
                      </div>
                    )}
                  </div>

                  {(d.followup_topics || d.action_plan) && (
                    <div className="rounded-xl bg-[#faf9f6] p-2.5 text-xs space-y-1">
                      {d.followup_topics && (
                        <p>
                          <strong>Follow-up Topics:</strong> {d.followup_topics}
                        </p>
                      )}
                      {d.action_plan && (
                        <p className="text-emerald-900">
                          <strong>Action Plan:</strong> {d.action_plan}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
