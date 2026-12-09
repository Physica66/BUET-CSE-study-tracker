"use client";

import React, { useMemo, useState } from "react";
import {
  BookOpen,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
  Flame,
  Layers,
  ListOrdered,
  NotebookPen,
  Plus,
  Sigma,
  Sparkles,
  Trash2,
  Youtube,
} from "lucide-react";
import { TopicFormulasSection } from "./TopicFormulasSection";
import { TopicLearningTools } from "./TopicLearningTools";
import { TopicResourcePicker } from "./TopicResourcePicker";
import { TopicYouTubeSection } from "./TopicYouTubeSection";
import type {
  Course,
  FeynmanCheckRecord,
  Material,
  RecallCard,
  TopicAnalytics,
  TopicFormula,
  TopicYoutubeClass,
} from "@/lib/types";

interface SyllabusHubProps {
  course: Course;
  topics: TopicAnalytics[];
  materials: Material[];
  youtubeClasses: TopicYoutubeClass[];
  feynmanChecks: FeynmanCheckRecord[];
  recallCards: RecallCard[];
  formulas: TopicFormula[];
  includeSeniorArchiveInAi?: boolean;
  onToggleSeniorInAi?: (next: boolean) => void;
  geminiConfigured: boolean;
  onRefresh: () => void;
  onJumpToQuestions: (topicId: number, serialMode?: boolean) => void;
  onTeachTopicWithResources?: (topicId: number, materialIds: number[]) => void;
  onOpenSettings: () => void;
}

const STAGES = [
  { key: "stage_slide_reviewed", label: "Slide", fullLabel: "Slide Reviewed" },
  { key: "stage_note_added", label: "Note", fullLabel: "Handwritten Note Added" },
  { key: "stage_qbank_solved", label: "Q-Bank", fullLabel: "Question Bank Solved" },
  { key: "stage_revision_ready", label: "Revision", fullLabel: "Revision Ready" },
] as const;

export function SyllabusHub({
  course,
  topics,
  materials,
  youtubeClasses,
  feynmanChecks,
  recallCards,
  formulas,
  includeSeniorArchiveInAi = false,
  onToggleSeniorInAi,
  geminiConfigured,
  onRefresh,
  onJumpToQuestions,
  onTeachTopicWithResources,
  onOpenSettings,
}: SyllabusHubProps) {
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [topicSubTab, setTopicSubTab] = useState<"notes_yt" | "formulas" | "feynman" | "recall">(
    "notes_yt"
  );
  const [topicSelectedMats, setTopicSelectedMats] = useState<Record<number, number[]>>({});
  const [draftNotes, setDraftNotes] = useState<Record<number, string>>({});
  const [savingNoteId, setSavingNoteId] = useState<number | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [newGroup, setNewGroup] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | "incomplete" | "high_priority">("all");

  const grouped = useMemo(() => {
    const filtered = topics.filter((t) => {
      if (filterMode === "incomplete") {
        return !(
          t.stage_slide_reviewed &&
          t.stage_note_added &&
          t.stage_qbank_solved &&
          t.stage_revision_ready
        );
      }
      if (filterMode === "high_priority") {
        return t.priority_score >= 15 || (t.total_marks >= 10 && t.solve_rate < 60);
      }
      return true;
    });

    const map = new Map<string, TopicAnalytics[]>();
    for (const t of filtered) {
      const group = t.module_group || "General";
      if (!map.has(group)) map.set(group, []);
      map.get(group)!.push(t);
    }
    return Array.from(map.entries());
  }, [topics, filterMode]);

  const stageTotals = useMemo(() => {
    const total = topics.length || 1;
    return {
      slide: Math.round((topics.filter((t) => t.stage_slide_reviewed).length / total) * 100),
      note: Math.round((topics.filter((t) => t.stage_note_added).length / total) * 100),
      qbank: Math.round((topics.filter((t) => t.stage_qbank_solved).length / total) * 100),
      revision: Math.round((topics.filter((t) => t.stage_revision_ready).length / total) * 100),
    };
  }, [topics]);

  async function toggleStage(topic: TopicAnalytics, field: (typeof STAGES)[number]["key"]) {
    const nextVal = topic[field] ? 0 : 1;
    await fetch(`/api/topics/${topic.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [field]: nextVal }),
    });
    onRefresh();
  }

  async function setConfidence(topic: TopicAnalytics, val: number) {
    await fetch(`/api/topics/${topic.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confidence: val }),
    });
    onRefresh();
  }

  async function saveTopicNotes(topicId: number) {
    setSavingNoteId(topicId);
    try {
      await fetch(`/api/topics/${topicId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes_md: draftNotes[topicId] ?? "" }),
      });
      onRefresh();
    } finally {
      setSavingNoteId(null);
    }
  }

  async function handleAddTopic(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    await fetch("/api/topics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        course_id: course.id,
        module_group: newGroup.trim() || "Custom Topics",
        title: newTitle.trim(),
        description: newDesc.trim(),
      }),
    });
    setNewTitle("");
    setNewDesc("");
    setShowAdd(false);
    onRefresh();
  }

  async function handleDeleteTopic(topicId: number) {
    await fetch(`/api/topics/${topicId}`, { method: "DELETE" });
    onRefresh();
  }

  return (
    <div className="space-y-6">
      {/* 4-Stage Mastery Pipeline Bar */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "1. Slide Reviewed", pct: stageTotals.slide, color: "bg-sky-600" },
          { label: "2. Note Added", pct: stageTotals.note, color: "bg-violet-600" },
          { label: "3. Q-Bank Solved", pct: stageTotals.qbank, color: "bg-amber-600" },
          { label: "4. Revision Ready", pct: stageTotals.revision, color: "bg-emerald-600" },
        ].map((stage) => (
          <div
            key={stage.label}
            className="rounded-xl border border-[#e5e0d8] bg-white p-3.5 shadow-xs"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[#525866]">
              <span>{stage.label}</span>
              <span className="font-mono font-semibold text-[#14171f]">{stage.pct}%</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#f2efe9]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${stage.color}`}
                style={{ width: `${stage.pct}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 rounded-xl border border-[#e5e0d8] bg-white p-1">
          {[
            { id: "all", label: `All Topics (${topics.length})` },
            { id: "incomplete", label: "In Progress" },
            { id: "high_priority", label: "High Exam Priority" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilterMode(tab.id as typeof filterMode)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                filterMode === tab.id
                  ? "bg-[#14171f] text-white"
                  : "text-[#525866] hover:bg-[#f2efe9]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#78131a]"
        >
          <Plus className="h-3.5 w-3.5" /> Add Atomic Topic
        </button>
      </div>

      {showAdd && (
        <form
          onSubmit={handleAddTopic}
          className="rounded-2xl border border-[#e5e0d8] bg-white p-4 shadow-xs"
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              placeholder="Module group (e.g. Graphs, Java OOP)"
              value={newGroup}
              onChange={(e) => setNewGroup(e.target.value)}
              className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-sm focus:border-[#9b1c24] focus:bg-white focus:outline-none"
            />
            <input
              type="text"
              required
              placeholder="Topic title (e.g. Strongly Connected Components)"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-sm focus:border-[#9b1c24] focus:bg-white focus:outline-none sm:col-span-2"
            />
          </div>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              placeholder="Short syllabus scope / key subtopics..."
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              className="flex-1 rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-sm focus:border-[#9b1c24] focus:bg-white focus:outline-none"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="rounded-xl border border-[#dcd6cc] px-3 py-2 text-xs font-semibold text-[#525866]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#14171f] px-4 py-2 text-xs font-semibold text-white"
              >
                Save Topic
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Official Syllabus Reference Strip */}
      {course.syllabus_raw && (
        <details className="group rounded-xl border border-[#e5e0d8] bg-[#faf9f6] px-4 py-2.5 text-xs text-[#525866]">
          <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-[#14171f]">
            <span className="inline-flex items-center gap-1.5">
              <BookOpen className="h-3.5 w-3.5 text-[#9b1c24]" />
              Official BUET CSE Syllabus Outline ({course.code})
              {course.old_equivalent && course.old_equivalent !== course.code && (
                <span className="ml-1 rounded-md bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] text-amber-800">
                  Legacy Code: {course.old_equivalent}
                </span>
              )}
            </span>
            <span className="text-[11px] font-normal text-[#8c857b] group-open:hidden">
              Show verbatim outline
            </span>
          </summary>
          <p className="mt-2 leading-relaxed text-[#525866]">{course.syllabus_raw}</p>
        </details>
      )}

      {/* Grouped Atomic Topic Rows */}
      <div className="space-y-5">
        {grouped.map(([groupName, items]) => (
          <div
            key={groupName}
            className="overflow-hidden rounded-2xl border border-[#e5e0d8] bg-white shadow-xs"
          >
            <div className="flex items-center justify-between border-b border-[#e5e0d8] bg-[#faf9f6] px-4 py-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#525866]">
                {groupName}
              </h3>
              <span className="font-mono text-xs text-[#8c857b]">{items.length} topics</span>
            </div>

            <div className="divide-y divide-[#efeae2]">
              {items.map((topic) => {
                const isExpanded = expandedId === topic.id;
                const doneStages =
                  topic.stage_slide_reviewed +
                  topic.stage_note_added +
                  topic.stage_qbank_solved +
                  topic.stage_revision_ready;
                const isHighTarget = topic.total_marks >= 10 && topic.solve_rate < 60;

                return (
                  <div key={topic.id} className="transition hover:bg-[#fcfbf9]">
                    <div className="flex flex-col gap-3 px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between">
                      {/* Left: Topic title & metadata */}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start gap-2">
                          <button
                            onClick={() => {
                              setExpandedId(isExpanded ? null : topic.id);
                              if (!(topic.id in draftNotes)) {
                                setDraftNotes((prev) => ({
                                  ...prev,
                                  [topic.id]: topic.notes_md || "",
                                }));
                              }
                            }}
                            className="mt-0.5 rounded p-0.5 text-[#8c857b] hover:bg-[#f2efe9] hover:text-[#14171f]"
                            title="Expand quick notes & details"
                          >
                            {isExpanded ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )}
                          </button>

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`text-sm font-semibold ${
                                  doneStages === 4
                                    ? "text-emerald-800"
                                    : "text-[#14171f]"
                                }`}
                              >
                                {topic.title}
                              </span>
                              {isHighTarget && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                                  <Flame className="h-3 w-3" /> Exam Target
                                </span>
                              )}
                              {topic.total_marks > 0 && (
                                <button
                                  onClick={() => onJumpToQuestions(topic.id, false)}
                                  className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-medium text-amber-800 hover:bg-amber-100"
                                  title="View linked Term Final / CT / Lab questions"
                                >
                                  {topic.total_marks}m · {topic.solved_count}/{topic.question_count} solved
                                </button>
                              )}
                              {topic.question_count > 0 && (
                                <button
                                  type="button"
                                  onClick={() => onJumpToQuestions(topic.id, true)}
                                  className="inline-flex items-center gap-1 rounded-full bg-[#9b1c24]/10 px-2 py-0.5 text-[11px] font-semibold text-[#9b1c24] hover:bg-[#9b1c24]/20"
                                  title="Solve all questions for this topic serially in chronological order"
                                >
                                  <ListOrdered className="h-3 w-3" /> Serial Q-Solve
                                </button>
                              )}
                              {topic.material_count > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                                  <FileText className="h-3 w-3" /> {topic.material_count}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setExpandedId(isExpanded ? null : topic.id);
                                  if (!(topic.id in draftNotes)) {
                                    setDraftNotes((prev) => ({
                                      ...prev,
                                      [topic.id]: topic.notes_md || "",
                                    }));
                                  }
                                }}
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition ${
                                  topic.youtube_count > 0
                                    ? topic.youtube_completed_count === topic.youtube_count
                                      ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                      : "bg-rose-50 text-rose-700 hover:bg-rose-100"
                                    : "bg-[#f2efe9] text-[#525866] hover:bg-[#e5e0d8]"
                                }`}
                                title="Open YouTube Classes & Summary Notes for this topic"
                              >
                                <Youtube className="h-3 w-3" />
                                {topic.youtube_count > 0
                                  ? `${topic.youtube_completed_count}/${topic.youtube_count} YT`
                                  : "YouTube"}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setExpandedId(topic.id);
                                  setTopicSubTab("feynman");
                                }}
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition ${
                                  topic.latest_feynman_score !== null
                                    ? topic.latest_feynman_score >= 75
                                      ? "bg-emerald-50 text-emerald-700"
                                      : "bg-amber-50 text-amber-800"
                                    : "bg-[#f2efe9] text-[#525866] hover:bg-[#e5e0d8]"
                                }`}
                                title="Open Feynman Technique Check"
                              >
                                <Brain className="h-3 w-3" />
                                {topic.latest_feynman_score !== null
                                  ? `Feynman ${topic.latest_feynman_score}%`
                                  : "Feynman"}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setExpandedId(topic.id);
                                  setTopicSubTab("recall");
                                }}
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition ${
                                  topic.due_recall_count > 0
                                    ? "bg-violet-100 text-violet-900"
                                    : "bg-[#f2efe9] text-[#525866] hover:bg-[#e5e0d8]"
                                }`}
                                title="Open Active-Recall Cards"
                              >
                                <Layers className="h-3 w-3" />
                                {topic.total_recall_count > 0
                                  ? `${topic.due_recall_count} due / ${topic.total_recall_count}`
                                  : "Recall"}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setExpandedId(topic.id);
                                  setTopicSubTab("formulas");
                                }}
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition ${
                                  topic.formula_count > 0
                                    ? "bg-sky-50 text-sky-800 hover:bg-sky-100"
                                    : "bg-[#f2efe9] text-[#525866] hover:bg-[#e5e0d8]"
                                }`}
                                title="Open Per-Topic Formula Vault"
                              >
                                <Sigma className="h-3 w-3" />
                                {topic.formula_count > 0
                                  ? `${topic.formula_count} Formulas`
                                  : "Formulas"}
                              </button>
                            </div>
                            <p className="mt-0.5 text-xs text-[#525866] line-clamp-2">
                              {topic.description}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Right: 4-Stage Pipeline Toggles + Confidence */}
                      <div className="flex flex-wrap items-center gap-2 pl-0 sm:pl-7 lg:pl-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {STAGES.map((st, idx) => {
                            const active = Boolean(topic[st.key]);
                            return (
                              <button
                                key={st.key}
                                onClick={() => toggleStage(topic, st.key)}
                                title={st.fullLabel}
                                className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition active:scale-95 ${
                                  active
                                    ? idx === 0
                                      ? "border-sky-200 bg-sky-50 text-sky-800"
                                      : idx === 1
                                      ? "border-violet-200 bg-violet-50 text-violet-800"
                                      : idx === 2
                                      ? "border-amber-200 bg-amber-50 text-amber-800"
                                      : "border-emerald-200 bg-emerald-50 text-emerald-800"
                                    : "border-[#e5e0d8] bg-white text-[#8c857b] hover:border-[#c8c0b4] hover:text-[#14171f]"
                                }`}
                              >
                                <CheckCircle2
                                  className={`h-3.5 w-3.5 ${
                                    active ? "opacity-100" : "opacity-35"
                                  }`}
                                />
                                {st.label}
                              </button>
                            );
                          })}
                        </div>

                        {/* Confidence 1-5 dots */}
                        <div
                          className="flex items-center gap-0.5 rounded-lg border border-[#e5e0d8] bg-[#faf9f6] px-2 py-1"
                          title="Confidence level (1-5)"
                        >
                          {[1, 2, 3, 4, 5].map((n) => (
                            <button
                              key={n}
                              onClick={() => setConfidence(topic, n)}
                              className={`h-2.5 w-2.5 rounded-full transition ${
                                n <= topic.confidence
                                  ? "bg-[#9b1c24]"
                                  : "bg-[#dcd6cc] hover:bg-[#b8b0a2]"
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Expanded Inline Topic Resource Picker + Revision Notes + YouTube + Feynman + Recall */}
                    {isExpanded && (
                      <div className="border-t border-[#efeae2] bg-[#faf9f6] px-4 py-4 sm:px-5 sm:pl-10 space-y-4">
                        {/* Topic-Driven Resource Selector */}
                        <TopicResourcePicker
                          topics={topics}
                          activeTopicId={topic.id}
                          materials={materials}
                          selectedMaterialIds={topicSelectedMats[topic.id] || []}
                          onChangeSelectedMaterialIds={(ids) =>
                            setTopicSelectedMats((prev) => ({ ...prev, [topic.id]: ids }))
                          }
                          includeSeniorArchive={includeSeniorArchiveInAi}
                          onToggleSeniorArchive={onToggleSeniorInAi}
                          formulasCount={topic.formula_count}
                          hasYoutubeSummary={Boolean(topic.youtube_summary_notes?.trim())}
                          onTeachSelected={
                            onTeachTopicWithResources
                              ? () =>
                                  onTeachTopicWithResources(
                                    topic.id,
                                    topicSelectedMats[topic.id] || []
                                  )
                              : undefined
                          }
                        />

                        {/* Sub-tab Strip */}
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e0d8] pb-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {[
                              { id: "notes_yt", label: "Notes & YouTube", icon: Youtube },
                              {
                                id: "formulas",
                                label: `Formulas (${topic.formula_count})`,
                                icon: Sigma,
                              },
                              { id: "feynman", label: "Feynman Check", icon: Brain },
                              {
                                id: "recall",
                                label: `Recall Cards (${topic.due_recall_count} due)`,
                                icon: Layers,
                              },
                            ].map((st) => {
                              const Icon = st.icon;
                              return (
                                <button
                                  key={st.id}
                                  type="button"
                                  onClick={() => setTopicSubTab(st.id as typeof topicSubTab)}
                                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                                    topicSubTab === st.id
                                      ? "bg-[#14171f] text-white"
                                      : "border border-[#dcd6cc] bg-white text-[#525866] hover:bg-[#f2efe9]"
                                  }`}
                                >
                                  <Icon className="h-3.5 w-3.5" /> {st.label}
                                </button>
                              );
                            })}
                          </div>
                          <button
                            onClick={() => handleDeleteTopic(topic.id)}
                            className="inline-flex items-center gap-1 text-xs text-[#8c857b] hover:text-rose-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Remove topic
                          </button>
                        </div>

                        {topicSubTab === "notes_yt" && (
                          <div>
                            <div className="mb-2 flex items-center justify-between">
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#14171f]">
                                <NotebookPen className="h-3.5 w-3.5 text-[#9b1c24]" />
                                Quick Formula / Key Proof Notes (also grounds Gemini Tutor)
                              </span>
                            </div>
                            <textarea
                              rows={3}
                              value={draftNotes[topic.id] ?? topic.notes_md ?? ""}
                              onChange={(e) =>
                                setDraftNotes((prev) => ({
                                  ...prev,
                                  [topic.id]: e.target.value,
                                }))
                              }
                              placeholder="Jot down key theorems, loop invariants, pointer pitfalls, or slide page numbers..."
                              className="w-full rounded-xl border border-[#dcd6cc] bg-white p-3 text-sm text-[#14171f] focus:border-[#9b1c24] focus:outline-none"
                            />
                            <div className="mt-2 flex items-center justify-between">
                              <span className="inline-flex items-center gap-1 text-[11px] text-[#8c857b]">
                                <Sparkles className="h-3 w-3" /> Saved notes automatically inform the course-scoped Gemini Tutor.
                              </span>
                              <button
                                onClick={() => saveTopicNotes(topic.id)}
                                disabled={savingNoteId === topic.id}
                                className="rounded-lg bg-[#14171f] px-3 py-1.5 text-xs font-semibold text-white hover:bg-black disabled:opacity-50"
                              >
                                {savingNoteId === topic.id ? "Saving..." : "Save Notes"}
                              </button>
                            </div>

                            <TopicYouTubeSection
                              topic={topic}
                              classes={youtubeClasses.filter((c) => c.topic_id === topic.id)}
                              geminiConfigured={geminiConfigured}
                              onRefresh={onRefresh}
                              onOpenSettings={onOpenSettings}
                            />
                          </div>
                        )}

                        {topicSubTab === "formulas" && (
                          <TopicFormulasSection
                            topic={topic}
                            formulas={formulas.filter((f) => f.topic_id === topic.id)}
                            topicMaterials={materials.filter((m) => m.topic_id === topic.id)}
                            geminiConfigured={geminiConfigured}
                            onRefresh={onRefresh}
                            onOpenSettings={onOpenSettings}
                          />
                        )}

                        {topicSubTab === "feynman" && (
                          <TopicLearningTools
                            mode="feynman"
                            topic={topic}
                            feynmanChecks={feynmanChecks.filter((c) => c.topic_id === topic.id)}
                            recallCards={recallCards.filter((c) => c.topic_id === topic.id)}
                            geminiConfigured={geminiConfigured}
                            onRefresh={onRefresh}
                            onOpenSettings={onOpenSettings}
                          />
                        )}

                        {topicSubTab === "recall" && (
                          <TopicLearningTools
                            mode="recall"
                            topic={topic}
                            feynmanChecks={feynmanChecks.filter((c) => c.topic_id === topic.id)}
                            recallCards={recallCards.filter((c) => c.topic_id === topic.id)}
                            geminiConfigured={geminiConfigured}
                            onRefresh={onRefresh}
                            onOpenSettings={onOpenSettings}
                          />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}

        {grouped.length === 0 && (
          <div className="rounded-2xl border border-dashed border-[#dcd6cc] bg-white p-10 text-center">
            <p className="text-sm font-medium text-[#525866]">
              No topics match this filter right now.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
