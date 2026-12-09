"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileCheck2,
  Loader2,
  MessageSquareText,
  Paperclip,
  Send,
  Settings,
  Sparkles,
  Target,
  Trash2,
} from "lucide-react";
import { formatClientApiError } from "@/lib/gemini-errors";
import { RichMathContent } from "./RichMathContent";
import type {
  AiGapAnalysisResult,
  AiNoteCheckResult,
  ChatMessage,
  Course,
  Material,
  TopicAnalytics,
} from "@/lib/types";

interface GeminiPanelProps {
  course: Course;
  topics: TopicAnalytics[];
  materials: Material[];
  chatHistory: ChatMessage[];
  geminiConfigured: boolean;
  geminiModel: string;
  onModelChange: (modelId: string) => void;
  onRefresh: () => void;
  onOpenSettings: () => void;
}

export function GeminiPanel({
  course,
  topics,
  materials,
  chatHistory,
  geminiConfigured,
  geminiModel,
  onModelChange,
  onRefresh,
  onOpenSettings,
}: GeminiPanelProps) {
  const [mode, setMode] = useState<"tutor" | "note_checker" | "gap_analyzer">("tutor");

  // Tutor state
  const [prompt, setPrompt] = useState("");
  const [attachedIds, setAttachedIds] = useState<number[]>([]);
  const [sending, setSending] = useState(false);
  const [tutorError, setTutorError] = useState<string | null>(null);
  const [lastAnsweredModel, setLastAnsweredModel] = useState<{
    model: string;
    fallback: boolean;
  } | null>(null);

  // Note checker state
  const [noteMatId, setNoteMatId] = useState<string>("");
  const [slideMatId, setSlideMatId] = useState<string>("");
  const [checkTopicId, setCheckTopicId] = useState<string>("");
  const [customCheckQ, setCustomCheckQ] = useState("");
  const [checkingNote, setCheckingNote] = useState(false);
  const [noteResult, setNoteResult] = useState<AiNoteCheckResult | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);

  // Gap analyzer state
  const [analyzingGap, setAnalyzingGap] = useState(false);
  const [gapResult, setGapResult] = useState<AiGapAnalysisResult | null>(null);
  const [gapError, setGapError] = useState<string | null>(null);

  function toggleAttach(id: number) {
    setAttachedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 3 ? [...prev, id] : prev
    );
  }

  async function handleSendTutor(e: React.FormEvent) {
    e.preventDefault();
    if (!geminiConfigured) {
      onOpenSettings();
      return;
    }
    if (!prompt.trim() || sending) return;
    setSending(true);
    setTutorError(null);
    try {
      const res = await fetch("/api/ai/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId: course.id,
          message: prompt.trim(),
          materialIds: attachedIds,
        }),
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
      if (data.model_used) {
        setLastAnsweredModel({
          model: data.model_used,
          fallback: Boolean(data.fallback_used),
        });
      }
      setPrompt("");
      onRefresh();
    } catch (err) {
      // Keep prompt intact in the input box so the user doesn't have to retype
      setTutorError(
        formatClientApiError(
          err,
          "Model is experiencing high demand right now; please retry or switch models in Settings."
        )
      );
    } finally {
      setSending(false);
    }
  }

  async function handleClearChat() {
    await fetch(`/api/ai/tutor?courseId=${course.id}`, { method: "DELETE" });
    onRefresh();
  }

  async function handleRunNoteCheck(e: React.FormEvent) {
    e.preventDefault();
    if (!geminiConfigured) {
      onOpenSettings();
      return;
    }
    if (!noteMatId) return;
    setCheckingNote(true);
    setNoteError(null);
    try {
      const res = await fetch("/api/ai/check-note", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId: course.id,
          noteMaterialId: Number(noteMatId),
          referenceSlideId: slideMatId ? Number(slideMatId) : null,
          topicId: checkTopicId ? Number(checkTopicId) : null,
          customQuestion: customCheckQ.trim() || undefined,
        }),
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
      setNoteResult(data.result);
    } catch (err) {
      setNoteError(
        formatClientApiError(
          err,
          "Model is experiencing high demand right now; please retry or switch models in Settings."
        )
      );
    } finally {
      setCheckingNote(false);
    }
  }

  async function handleRunGapAnalysis() {
    if (!geminiConfigured) {
      onOpenSettings();
      return;
    }
    setAnalyzingGap(true);
    setGapError(null);
    try {
      const res = await fetch("/api/ai/gap-analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId: course.id }),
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
      setGapResult(data.result);
    } catch (err) {
      setGapError(
        formatClientApiError(
          err,
          "Model is experiencing high demand right now; please retry or switch models in Settings."
        )
      );
    } finally {
      setAnalyzingGap(false);
    }
  }

  const quickPrompts = [
    `Summarize the top exam-heavy concepts in ${course.code} from my syllabus.`,
    `Quiz me with 3 BUET Term Final style questions on my incomplete topics.`,
    `Walk me through common mistakes students make in ${course.code} exams.`,
  ];

  return (
    <div className="space-y-5">
      {!geminiConfigured && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3.5">
          <div className="flex items-center gap-2.5 text-xs text-amber-950">
            <Sparkles className="h-4 w-4 text-amber-700" />
            <span>
              <strong>Connect your Gemini API Key</strong> to enable Multimodal Note Checking, Past-Paper Gap Analysis, Auto-Tagging, and the Grounded Course Tutor.
            </span>
          </div>
          <button
            onClick={onOpenSettings}
            className="rounded-xl bg-[#9b1c24] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#78131a]"
          >
            Add API Key
          </button>
        </div>
      )}

      {/* Quick Model Switcher: Gemini 4 Hydrogen (default) ↔ Gemini 4 Neon */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e5e0d8] bg-white px-4 py-3 shadow-xs">
        <div className="flex items-center gap-2 text-xs">
          <Sparkles className="h-4 w-4 text-[#9b1c24]" />
          <span className="font-semibold text-[#14171f]">Active Engine:</span>
          <span className="rounded-md bg-[#f2efe9] px-2 py-0.5 font-mono text-[11px] font-bold text-[#14171f]">
            {geminiModel}
          </span>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-[#e5e0d8] bg-[#faf9f6] p-1">
          {[
            { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen" },
            { id: "gemini-4-neon", label: "Gemini 4 Neon" },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onModelChange(m.id)}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                geminiModel === m.id
                  ? "bg-[#9b1c24] text-white shadow-xs"
                  : "text-[#525866] hover:bg-white hover:text-[#14171f]"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Mode Selector */}
      <div className="grid gap-2.5 sm:grid-cols-3">
        {[
          {
            id: "tutor",
            icon: MessageSquareText,
            title: "Course-Scoped Study Tutor",
            sub: "Grounded in syllabus, notes & uploaded slides",
          },
          {
            id: "note_checker",
            icon: FileCheck2,
            title: "Handwritten Note Checker",
            sub: "Spot missing steps, sign errors & edge cases",
          },
          {
            id: "gap_analyzer",
            icon: Target,
            title: "Past-Paper Gap Analyzer",
            sub: "Ranked high-ROI Term Final study order",
          },
        ].map((item) => {
          const Icon = item.icon;
          const active = mode === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setMode(item.id as typeof mode)}
              className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition ${
                active
                  ? "border-[#9b1c24] bg-[#9b1c24]/5 shadow-xs"
                  : "border-[#e5e0d8] bg-white hover:border-[#cfc8bc]"
              }`}
            >
              <div
                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                  active ? "bg-[#9b1c24] text-white" : "bg-[#f2efe9] text-[#525866]"
                }`}
              >
                <Icon className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-[#14171f]">{item.title}</p>
                <p className="mt-0.5 text-[11px] text-[#525866]">{item.sub}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* MODE 1: COURSE-SCOPED TUTOR */}
      {mode === "tutor" && (
        <div className="rounded-2xl border border-[#e5e0d8] bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e0d8] bg-[#faf9f6] px-5 py-3 rounded-t-2xl">
            <div className="text-xs font-semibold text-[#14171f]">
              {course.code} Grounded Tutor · Automatically knows your syllabus, topic notes & unsolved questions
            </div>
            {chatHistory.length > 0 && (
              <button
                onClick={handleClearChat}
                className="inline-flex items-center gap-1 text-xs text-[#8c857b] hover:text-rose-700"
              >
                <Trash2 className="h-3.5 w-3.5" /> Clear chat
              </button>
            )}
          </div>

          {/* Optional File Grounding Strip */}
          {materials.length > 0 && (
            <div className="border-b border-[#efeae2] px-5 py-2.5">
              <p className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-[#525866]">
                <Paperclip className="h-3 w-3" /> Ground answers in up to 3 uploaded files (slides / notes):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {materials.map((m) => {
                  const selected = attachedIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleAttach(m.id)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                        selected
                          ? "border-[#9b1c24] bg-[#9b1c24] text-white"
                          : "border-[#e5e0d8] bg-[#faf9f6] text-[#525866] hover:border-[#c8c0b4]"
                      }`}
                    >
                      {m.title}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Chat Messages */}
          <div className="max-h-[420px] min-h-[260px] space-y-3 overflow-y-auto p-5">
            {chatHistory.length === 0 ? (
              <div className="py-8 text-center">
                <Sparkles className="mx-auto h-7 w-7 text-[#9b1c24]/60" />
                <p className="mt-2 text-sm font-semibold text-[#14171f]">
                  Ask anything scoped to {course.code}: {course.title}
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {quickPrompts.map((qp, idx) => (
                    <button
                      key={idx}
                      onClick={() => setPrompt(qp)}
                      className="rounded-xl border border-[#e5e0d8] bg-[#faf9f6] px-3 py-1.5 text-xs text-[#525866] hover:border-[#9b1c24]/40 hover:text-[#14171f]"
                    >
                      {qp}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              chatHistory.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                      msg.role === "user"
                        ? "whitespace-pre-wrap bg-[#14171f] text-white"
                        : "border border-[#e5e0d8] bg-[#faf9f6] text-[#14171f]"
                    }`}
                  >
                    {msg.role === "assistant" ? (
                      <RichMathContent text={msg.content} />
                    ) : (
                      msg.content
                    )}
                  </div>
                </div>
              ))
            )}
            {sending && (
              <div className="flex items-center gap-2 text-xs text-[#8c857b]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#9b1c24]" />
                Gemini is reading your course context...
              </div>
            )}
          </div>

          {tutorError && (
            <div className="mx-5 mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
              <span>{tutorError}</span>
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2 py-1 text-[10px] font-semibold text-rose-900 hover:bg-rose-100"
              >
                <Settings className="h-3 w-3" /> Switch Model
              </button>
            </div>
          )}

          {lastAnsweredModel && (
            <div className="mx-5 mb-2 flex items-center justify-end">
              <span
                className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                  lastAnsweredModel.fallback
                    ? "border-amber-300 bg-amber-50 text-amber-900"
                    : "border-[#e5e0d8] bg-[#faf9f6] text-[#525866]"
                }`}
              >
                Answered by {lastAnsweredModel.model}
                {lastAnsweredModel.fallback ? " (fallback)" : ""}
              </span>
            </div>
          )}

          <form
            onSubmit={handleSendTutor}
            className="flex items-center gap-2 border-t border-[#e5e0d8] p-3.5"
          >
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={`Ask about ${course.code} proofs, dry runs, C++/Java behavior, or past questions...`}
              className="flex-1 rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3.5 py-2 text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !prompt.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#78131a] disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" /> Send
            </button>
          </form>
        </div>
      )}

      {/* MODE 2: HANDWRITTEN NOTE & DERIVATION CHECKER */}
      {mode === "note_checker" && (
        <div className="space-y-4">
          <form
            onSubmit={handleRunNoteCheck}
            className="rounded-2xl border border-[#e5e0d8] bg-white p-5 shadow-xs space-y-4"
          >
            <div>
              <h3 className="text-sm font-bold text-[#14171f]">
                Check Handwritten Notes, Proofs & Memory Diagrams Against Lecture Slides
              </h3>
              <p className="text-xs text-[#525866]">
                Upload a photo/PDF of your handwritten derivation in the Material Vault first, then select it below.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#8c857b]">
                  Your Handwritten Note *
                </label>
                <select
                  required
                  value={noteMatId}
                  onChange={(e) => setNoteMatId(e.target.value)}
                  className="w-full rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs"
                >
                  <option value="">Select uploaded note / image...</option>
                  {materials.map((m) => (
                    <option key={m.id} value={m.id}>
                      [{m.kind}] {m.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#8c857b]">
                  Reference Lecture Slide (Optional)
                </label>
                <select
                  value={slideMatId}
                  onChange={(e) => setSlideMatId(e.target.value)}
                  className="w-full rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs"
                >
                  <option value="">None (use syllabus knowledge)</option>
                  {materials.map((m) => (
                    <option key={m.id} value={m.id}>
                      [{m.kind}] {m.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#8c857b]">
                  Syllabus Topic (Optional)
                </label>
                <select
                  value={checkTopicId}
                  onChange={(e) => setCheckTopicId(e.target.value)}
                  className="w-full rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs"
                >
                  <option value="">Auto-detect topic</option>
                  {topics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                value={customCheckQ}
                onChange={(e) => setCustomCheckQ(e.target.value)}
                placeholder="Optional focus (e.g. 'Check my Gram-Schmidt projection sign on page 2')"
                className="flex-1 rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={!noteMatId || checkingNote}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#9b1c24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#78131a] disabled:opacity-45"
              >
                {checkingNote ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileCheck2 className="h-3.5 w-3.5" />
                )}
                {checkingNote ? "Inspecting Derivation..." : "Run Note Check"}
              </button>
            </div>
            {noteError && <p className="text-xs text-rose-700">{noteError}</p>}
          </form>

          {noteResult && (
            <div className="rounded-2xl border border-[#e5e0d8] bg-white p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#efeae2] pb-3">
                <div>
                  <h4 className="text-sm font-bold text-[#14171f]">Verification Report</h4>
                  <p className="mt-0.5 text-xs text-[#525866]">{noteResult.overall_assessment}</p>
                </div>
                <div className="rounded-xl bg-[#14171f] px-3.5 py-2 text-center text-white">
                  <p className="text-[10px] uppercase tracking-wider text-slate-300">Accuracy</p>
                  <p className="font-mono text-lg font-bold">{noteResult.accuracy_score}%</p>
                </div>
              </div>

              {noteResult.issues.length > 0 && (
                <div className="space-y-2">
                  <h5 className="text-xs font-bold uppercase text-rose-800">
                    Issues & Sign/Logic Fixes ({noteResult.issues.length})
                  </h5>
                  {noteResult.issues.map((iss, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-rose-200 bg-rose-50/50 p-3 text-xs"
                    >
                      <div className="flex items-center gap-2 font-semibold text-rose-900">
                        <AlertCircle className="h-3.5 w-3.5" />
                        <span className="uppercase">[{iss.severity}]</span>
                        <span>{iss.location}</span>
                      </div>
                      <p className="mt-1 text-[#14171f]">
                        <strong>Problem:</strong> {iss.problem}
                      </p>
                      <p className="mt-1 text-emerald-900">
                        <strong>Correction:</strong> {iss.correction}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl bg-emerald-50/60 p-3.5 text-xs">
                  <h5 className="mb-1.5 flex items-center gap-1 font-bold text-emerald-900">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Correct Steps
                  </h5>
                  <ul className="list-disc space-y-1 pl-4 text-emerald-950">
                    {noteResult.correct_steps.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl bg-amber-50/70 p-3.5 text-xs">
                  <h5 className="mb-1.5 font-bold text-amber-900">
                    Missing Edge Cases & Term Final Tips
                  </h5>
                  <ul className="list-disc space-y-1 pl-4 text-amber-950">
                    {noteResult.missing_edge_cases.map((s, i) => (
                      <li key={`e-${i}`}>{s}</li>
                    ))}
                    {noteResult.exam_tips.map((s, i) => (
                      <li key={`t-${i}`}>{s}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODE 3: PAST-PAPER PATTERN & GAP ANALYZER */}
      {mode === "gap_analyzer" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#e5e0d8] bg-white p-5 shadow-xs">
            <div>
              <h3 className="text-sm font-bold text-[#14171f]">
                Past-Paper Pattern & Exam-Gap Study Order ({course.code})
              </h3>
              <p className="mt-0.5 text-xs text-[#525866]">
                Gemini cross-references your 4-stage mastery status against historical BUET Term Final marks & solve counts to build an optimal exam sprint plan.
              </p>
            </div>
            <button
              onClick={handleRunGapAnalysis}
              disabled={analyzingGap}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#78131a] disabled:opacity-50"
            >
              {analyzingGap ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Target className="h-3.5 w-3.5" />
              )}
              {analyzingGap ? "Analyzing Past Papers..." : "Generate Targeted Study Order"}
            </button>
          </div>

          {gapError && (
            <div className="rounded-xl bg-rose-50 px-4 py-3 text-xs text-rose-800">{gapError}</div>
          )}

          {gapResult && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[#9b1c24]/25 bg-white p-5 shadow-xs">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#9b1c24]">
                  Executive Exam Diagnosis
                </h4>
                <p className="mt-2 text-sm leading-relaxed text-[#14171f]">
                  {gapResult.executive_summary}
                </p>
              </div>

              <div className="space-y-2.5">
                {gapResult.priority_order.map((step) => (
                  <div
                    key={step.rank}
                    className="flex flex-col gap-2 rounded-2xl border border-[#e5e0d8] bg-white p-4 shadow-xs sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="flex items-start gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#14171f] font-mono text-xs font-bold text-white">
                        #{step.rank}
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h5 className="text-sm font-bold text-[#14171f]">{step.topic_title}</h5>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              step.urgency === "critical"
                                ? "bg-rose-100 text-rose-800"
                                : step.urgency === "high"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-sky-100 text-sky-800"
                            }`}
                          >
                            {step.urgency}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#525866]">{step.rationale}</p>
                        <p className="mt-1.5 text-xs font-medium text-[#14171f]">
                          → Action: {step.recommended_action}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-lg bg-[#f2efe9] px-2.5 py-1 font-mono text-xs font-semibold text-[#14171f]">
                      ~{step.estimated_hours}h
                    </span>
                  </div>
                ))}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-[#e5e0d8] bg-white p-4">
                  <h5 className="text-xs font-bold uppercase text-[#525866]">
                    Repeated Term Final Patterns
                  </h5>
                  <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-[#14171f]">
                    {gapResult.repeated_patterns.map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-2xl border border-[#e5e0d8] bg-white p-4">
                  <h5 className="text-xs font-bold uppercase text-emerald-800">
                    High-ROI Quick Wins
                  </h5>
                  <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-[#14171f]">
                    {gapResult.quick_wins.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
