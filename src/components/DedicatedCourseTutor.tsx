"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Code2,
  FileText,
  GraduationCap,
  Loader2,
  Plus,
  Send,
  Settings,
  Sparkles,
  Trash2,
  Volume2,
} from "lucide-react";
import { CartoonTeacherAvatar } from "./CartoonTeacherAvatar";
import { RichMathContent } from "./RichMathContent";
import { TopicResourcePicker } from "./TopicResourcePicker";
import { VoicePlaybackBar } from "./VoicePlaybackBar";
import { getCourseTeacherPersona } from "@/lib/course-personas";
import { formatClientApiError } from "@/lib/gemini-errors";
import {
  classifyCourseTutorExpression,
  splitSpeechSegments,
  type SpeechSegment,
} from "@/lib/speech-teaching";
import type {
  Course,
  CourseTutorMessage,
  CourseTutorSession,
  Material,
  TopicAnalytics,
  TopicFormula,
  TutorExpression,
  TutorMasteryStage,
  TutorTargetExamMode,
} from "@/lib/types";

interface DedicatedCourseTutorProps {
  course: Course;
  topics: TopicAnalytics[];
  materials: Material[];
  formulas?: TopicFormula[];
  initialTopicId?: number | null;
  initialMaterialIds?: number[];
  launchNonce?: number;
  includeSeniorArchiveInAi?: boolean;
  onToggleSeniorInAi?: (next: boolean) => void;
  geminiConfigured: boolean;
  onOpenSettings: () => void;
}

const STAGE_OPTIONS: Array<{ id: TutorMasteryStage; label: string }> = [
  { id: "beginner", label: "Beginner (From Scratch)" },
  { id: "intermediate", label: "Intermediate (Examples & Edge Cases)" },
  { id: "advanced", label: "Advanced (Exam Twists)" },
  { id: "exam_drill", label: "Solve Past Questions" },
];

export function DedicatedCourseTutor({
  course,
  topics,
  materials,
  formulas = [],
  initialTopicId = null,
  initialMaterialIds,
  launchNonce = 0,
  includeSeniorArchiveInAi = false,
  onToggleSeniorInAi,
  geminiConfigured,
  onOpenSettings,
}: DedicatedCourseTutorProps) {
  const persona = useMemo(() => getCourseTeacherPersona(course.code), [course.code]);
  const [sessions, setSessions] = useState<CourseTutorSession[]>([]);
  const [activeSession, setActiveSession] = useState<CourseTutorSession | null>(null);
  const [messages, setMessages] = useState<CourseTutorMessage[]>([]);

  // Top controls
  const [topicId, setTopicId] = useState<string>(initialTopicId ? String(initialTopicId) : "");
  const [masteryStage, setMasteryStage] = useState<TutorMasteryStage>("beginner");
  const [examMode, setExamMode] = useState<TutorTargetExamMode>(
    course.type === "sessional" ? "lab_quiz" : "term_final"
  );
  const [selectedSlideIds, setSelectedSlideIds] = useState<number[]>(initialMaterialIds || []);
  const [includeFormulas, setIncludeFormulas] = useState(true);
  const [includeYoutubeSummary, setIncludeYoutubeSummary] = useState(true);
  const [conceptClear, setConceptClear] = useState(false);

  // Input & sending state
  const [prompt, setPrompt] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastModelUsed, setLastModelUsed] = useState<string>("gemini-4-hydrogen");
  const [lastFallbackUsed, setLastFallbackUsed] = useState(false);

  // Interactive Scratchpad state
  const [showScratchpad, setShowScratchpad] = useState(false);
  const [scratchpadMode, setScratchpadMode] = useState<"code" | "trace" | "math">("code");
  const [scratchpadText, setScratchpadText] = useState("");

  // Cartoon Teacher Avatar & Voice Playback state
  const [expression, setExpression] = useState<TutorExpression>("idle");
  const [gesture, setGesture] = useState<string>("calm_stance");
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [compactAvatar, setCompactAvatar] = useState(false);
  const [selectedVoiceMsgId, setSelectedVoiceMsgId] = useState<number | null>(null);
  const [voiceAutoPlaySignal, setVoiceAutoPlaySignal] = useState(0);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const choreographyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopChoreography = useCallback(() => {
    if (choreographyTimerRef.current) {
      clearTimeout(choreographyTimerRef.current);
      choreographyTimerRef.current = null;
    }
  }, []);

  const runExpressionChoreography = useCallback(
    (replyText: string, finalExpr: TutorExpression, finalGesture: string) => {
      stopChoreography();
      const segs = splitSpeechSegments(replyText);
      if (segs.length <= 1) {
        setExpression(finalExpr);
        setGesture(finalGesture);
        return;
      }

      const maxBeats = Math.min(segs.length, 6);
      let step = 0;

      const tick = () => {
        if (step >= maxBeats) {
          setExpression(finalExpr);
          setGesture(finalGesture);
          choreographyTimerRef.current = null;
          return;
        }
        const seg = segs[step];
        const next = classifyCourseTutorExpression(seg.displayText, step, segs.length);
        setExpression(next.expression);
        setGesture(next.gesture);
        step += 1;
        choreographyTimerRef.current = setTimeout(tick, 1850);
      };

      tick();
    },
    [stopChoreography]
  );

  // Dynamic thinking animation while awaiting Gemini response
  useEffect(() => {
    if (!sending) return;
    stopChoreography();
    setExpression("thinking");
    setGesture("chin_tap");
    let flip = false;
    const id = setInterval(() => {
      flip = !flip;
      setExpression(flip ? "pointing_rule" : "thinking");
      setGesture(flip ? "review_slides" : "chin_tap");
    }, 1650);
    return () => clearInterval(id);
  }, [sending, stopChoreography]);

  const loadSessions = useCallback(async () => {
    const res = await fetch(`/api/courses/${course.id}/tutor/sessions`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setSessions(data.sessions || []);
      return (data.sessions || []) as CourseTutorSession[];
    }
    return [];
  }, [course.id]);

  const openSession = useCallback(async (sessionId: number) => {
    const res = await fetch(`/api/tutor/sessions/${sessionId}`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      const s: CourseTutorSession = data.session;
      const msgs: CourseTutorMessage[] = data.messages || [];
      setActiveSession(s);
      setMessages(msgs);
      setTopicId(s.topic_id ? String(s.topic_id) : "");
      setMasteryStage(s.mastery_stage);
      setExamMode(s.target_exam_mode);
      setSelectedSlideIds(s.selected_material_ids || []);

      const lastAssistant = [...msgs].reverse().find((m) => m.role === "assistant");
      if (lastAssistant) {
        setExpression(lastAssistant.tutor_expression || "explaining");
        setGesture(lastAssistant.tutor_gesture || "open_hands");
      } else {
        setExpression("idle");
        setGesture("calm_stance");
      }
    }
  }, []);

  useEffect(() => {
    setActiveSession(null);
    setMessages([]);
    setConceptClear(false);
    setExpression("idle");
    loadSessions().then((list) => {
      if (launchNonce > 0 && initialTopicId) {
        // Launched explicitly from SyllabusHub with a chosen topic & selected resources
        setTopicId(String(initialTopicId));
        setSelectedSlideIds(initialMaterialIds || []);
        return;
      }
      if (list.length > 0) {
        openSession(list[0].id);
      }
    });
  }, [course.id, loadSessions, openSession, launchNonce, initialTopicId, initialMaterialIds]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, sending]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      stopChoreography();
    };
  }, [stopChoreography]);

  const activeVoiceMessage = useMemo(() => {
    if (selectedVoiceMsgId !== null) {
      const found = messages.find((m) => m.id === selectedVoiceMsgId && m.role === "assistant");
      if (found) return found;
    }
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant") return messages[i];
    }
    return null;
  }, [messages, selectedVoiceMsgId]);

  const activeVoiceTotal = useMemo(
    () => (activeVoiceMessage ? splitSpeechSegments(activeVoiceMessage.content).length : 0),
    [activeVoiceMessage]
  );

  const handleVoiceSegmentChange = useCallback(
    (seg: SpeechSegment, playing: boolean) => {
      if (playing) stopChoreography();
      const next = classifyCourseTutorExpression(
        seg.displayText,
        seg.index,
        Math.max(1, activeVoiceTotal)
      );
      setExpression(next.expression);
      setGesture(next.gesture);
    },
    [stopChoreography, activeVoiceTotal]
  );

  function stopSpeaking() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }

  async function createSession(customTitle?: string): Promise<CourseTutorSession | null> {
    const res = await fetch(`/api/courses/${course.id}/tutor/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        topic_id: topicId ? Number(topicId) : null,
        title: customTitle,
        mastery_stage: masteryStage,
        target_exam_mode: examMode,
        selected_material_ids: selectedSlideIds,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const created: CourseTutorSession = data.session;
    setSessions((prev) => [created, ...prev]);
    setActiveSession(created);
    setMessages([]);
    setExpression("idle");
    return created;
  }

  async function handleDeleteSession(sid: number) {
    await fetch(`/api/tutor/sessions/${sid}`, { method: "DELETE" });
    const remaining = sessions.filter((s) => s.id !== sid);
    setSessions(remaining);
    if (activeSession?.id === sid) {
      if (remaining.length > 0) {
        openSession(remaining[0].id);
      } else {
        setActiveSession(null);
        setMessages([]);
      }
    }
  }

  async function sendTutorMessage(
    textToSend: string,
    stageOverride?: TutorMasteryStage,
    attachedScratchpad?: string
  ) {
    if (!textToSend.trim() || sending) return;
    if (!geminiConfigured) {
      onOpenSettings();
      return;
    }

    setSending(true);
    setError(null);
    setConceptClear(false);
    stopSpeaking();
    setExpression("thinking");
    setGesture("chin_tap");

    const trimmedPrompt = textToSend.trim();
    const tempId = Date.now();
    let optimisticAdded = false;

    try {
      let currentSession = activeSession;
      if (!currentSession) {
        currentSession = await createSession();
      }
      if (!currentSession) throw new Error("Could not initialize tutor session");

      const effectiveStage = stageOverride || masteryStage;
      if (stageOverride) setMasteryStage(stageOverride);

      const cleanScratch = (attachedScratchpad ?? "").trim();
      const displayContent = cleanScratch
        ? `${trimmedPrompt}\n\n[Scratchpad (${scratchpadMode})]:\n\`\`\`\n${cleanScratch}\n\`\`\``
        : trimmedPrompt;

      // Optimistically render user bubble while keeping prompt preserved until success
      const tempUserMsg: CourseTutorMessage = {
        id: tempId,
        session_id: currentSession.id,
        role: "user",
        content: displayContent,
        referenced_slides: [],
        tutor_expression: "idle",
        tutor_gesture: "none",
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, tempUserMsg]);
      optimisticAdded = true;

      const res = await fetch(`/api/tutor/sessions/${currentSession.id}/message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmedPrompt,
          scratchpad: cleanScratch || undefined,
          topic_id: topicId ? Number(topicId) : null,
          mastery_stage: effectiveStage,
          target_exam_mode: examMode,
          selected_material_ids: selectedSlideIds,
          include_formulas: includeFormulas,
          include_youtube_summary: includeYoutubeSummary,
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

      const assistantMsg: CourseTutorMessage = data.message;
      setMessages((prev) => [...prev, assistantMsg]);
      setSelectedVoiceMsgId(assistantMsg.id);
      setPrompt("");
      const finalExpr = assistantMsg.tutor_expression || "explaining";
      const finalGest = assistantMsg.tutor_gesture || "open_hands";
      if (data.model_used || assistantMsg.model_used) {
        setLastModelUsed(data.model_used || assistantMsg.model_used || "gemini-4-hydrogen");
        setLastFallbackUsed(Boolean(data.fallback_used || assistantMsg.fallback_used));
      }

      if (ttsEnabled) {
        setVoiceAutoPlaySignal((s) => s + 1);
      } else {
        runExpressionChoreography(assistantMsg.content, finalExpr, finalGest);
      }

      loadSessions();
    } catch (err) {
      // Roll back optimistic bubble & keep typed question preserved in input box
      if (optimisticAdded) {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
      }
      setPrompt(trimmedPrompt);
      setError(
        formatClientApiError(
          err,
          "Model is experiencing high demand right now; please retry or switch models in Settings."
        )
      );
      setExpression("idle");
      setGesture("calm_stance");
    } finally {
      setSending(false);
    }
  }

  const selectedTopicObj = topics.find((t) => String(t.id) === topicId) || null;
  const topicLabel = selectedTopicObj ? `"${selectedTopicObj.title}"` : `${course.code}`;
  const topicFormulasCount = useMemo(
    () =>
      selectedTopicObj
        ? formulas.filter((f) => f.topic_id === selectedTopicObj.id).length
        : formulas.length,
    [formulas, selectedTopicObj]
  );
  const hasTopicYtSummary = Boolean(selectedTopicObj?.youtube_summary_notes?.trim());

  const starterActions: Array<{
    label: string;
    stage: TutorMasteryStage;
    prompt: string;
  }> = [
    {
      label: "Teach This Topic From Scratch",
      stage: "beginner",
      prompt: `Teach me ${topicLabel} completely from scratch using intuitive examples and my teacher's slides, then check my understanding with a quick checkpoint question.`,
    },
    {
      label: "Explain Hard Slide Concepts",
      stage: "intermediate",
      prompt: `Break down the hardest concepts, formulas, and subtle edge cases in ${topicLabel} from the attached slides with worked examples.`,
    },
    {
      label: "Coach Me Through Past Questions",
      stage: "exam_drill",
      prompt: `Coach me step-by-step through a realistic past ${examMode.replace("_", " ")} question on ${topicLabel}. Give me the problem and a hint first instead of the full answer.`,
    },
    {
      label: "Quiz Me Before Moving On",
      stage: "advanced",
      prompt: `Give me 2 sharp conceptual / exam-twist checkpoint questions on ${topicLabel} to verify I'm ready before moving to the next topic.`,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Top Tutor Configuration Bar */}
      <div className="rounded-2xl border border-[#e5e0d8] bg-white p-4 shadow-xs space-y-3">
        <div className="grid gap-2.5 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-[#8c857b]">
              1. Syllabus Topic
            </label>
            <select
              value={topicId}
              onChange={(e) => setTopicId(e.target.value)}
              className="w-full rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs font-semibold text-[#14171f]"
            >
              <option value="">Whole Course ({course.code})</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  [{t.module_group}] {t.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-[#8c857b]">
              2. Learning Level
            </label>
            <select
              value={masteryStage}
              onChange={(e) => setMasteryStage(e.target.value as TutorMasteryStage)}
              className="w-full rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs font-semibold text-[#14171f]"
            >
              {STAGE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-[#8c857b]">
              3. Target Exam Focus
            </label>
            <select
              value={examMode}
              onChange={(e) => setExamMode(e.target.value as TutorTargetExamMode)}
              className="w-full rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs font-semibold text-[#14171f]"
            >
              <option value="all">All Evaluations</option>
              {course.type === "theory" ? (
                <>
                  <option value="term_final">Term Final</option>
                  <option value="ct">Class Test (CT)</option>
                </>
              ) : (
                <option value="lab_quiz">Lab Quiz (Sessional)</option>
              )}
            </select>
          </div>
        </div>

        {/* 4. Topic-Driven Resource Selector (Slides, Q-Banks, Notes, Formulas, YT Summary, Senior Archive) */}
        <div className="border-t border-[#efeae2] pt-2.5">
          <TopicResourcePicker
            topics={topics}
            activeTopicId={topicId ? Number(topicId) : null}
            materials={materials}
            selectedMaterialIds={selectedSlideIds}
            onChangeSelectedMaterialIds={setSelectedSlideIds}
            includeSeniorArchive={includeSeniorArchiveInAi}
            onToggleSeniorArchive={onToggleSeniorInAi}
            includeFormulas={includeFormulas}
            onToggleFormulas={setIncludeFormulas}
            includeYoutubeSummary={includeYoutubeSummary}
            onToggleYoutubeSummary={setIncludeYoutubeSummary}
            formulasCount={topicFormulasCount}
            hasYoutubeSummary={hasTopicYtSummary}
          />
        </div>
      </div>

      {/* Main Split: Animated Teacher + Sessions Sidebar | Chat Lesson Area */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left Column: Animated Cartoon Teacher + Persistent Sessions */}
        <div className="space-y-4 lg:col-span-4">
          <CartoonTeacherAvatar
            expression={expression}
            gesture={gesture}
            isSpeaking={isSpeaking}
            ttsEnabled={ttsEnabled}
            compact={compactAvatar}
            courseCode={course.code}
            onSelectExpression={(expr) => {
              stopChoreography();
              setExpression(expr);
              setGesture(`preview_${expr}`);
            }}
            onToggleTts={() => {
              if (ttsEnabled) stopSpeaking();
              setTtsEnabled((v) => !v);
            }}
            onToggleCompact={() => setCompactAvatar((v) => !v)}
          />

          {/* Course-Specific Teacher Voice Playback With Scrubber, Rewind, Forward & Speed */}
          {activeVoiceMessage && (
            <VoicePlaybackBar
              text={activeVoiceMessage.content}
              label={`${persona.name} Voice`}
              voiceProfile={persona.voice}
              autoPlaySignal={voiceAutoPlaySignal}
              onSegmentChange={handleVoiceSegmentChange}
              onSpeakingChange={setIsSpeaking}
            />
          )}

          {/* Persistent Course Tutor Sessions */}
          <div className="rounded-2xl border border-[#e5e0d8] bg-white p-4 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-bold text-[#14171f]">
                <BookOpen className="h-3.5 w-3.5 text-[#9b1c24]" />
                Saved Lessons ({sessions.length})
              </span>
              <button
                type="button"
                onClick={() => createSession()}
                className="inline-flex items-center gap-1 rounded-lg bg-[#14171f] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-black"
              >
                <Plus className="h-3 w-3" /> New Lesson
              </button>
            </div>

            {sessions.length === 0 ? (
              <p className="text-[11px] text-[#8c857b]">
                Pick a starter action or type below to start your first saved {course.code} lesson.
              </p>
            ) : (
              <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                {sessions.map((s) => {
                  const isActive = activeSession?.id === s.id;
                  return (
                    <div
                      key={s.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-xs transition ${
                        isActive
                          ? "border-[#9b1c24] bg-[#9b1c24]/5"
                          : "border-[#efeae2] bg-[#faf9f6] hover:bg-white"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => openSession(s.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate font-semibold text-[#14171f]">{s.title}</p>
                        <p className="truncate text-[10px] text-[#8c857b]">
                          {s.mastery_stage} · {s.target_exam_mode} · {s.message_count ?? 0} msgs
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSession(s.id)}
                        className="shrink-0 rounded p-1 text-[#8c857b] hover:bg-rose-50 hover:text-rose-700"
                        title="Delete lesson"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Interactive Progressive Tutoring Thread */}
        <div className="flex flex-col rounded-2xl border border-[#e5e0d8] bg-white shadow-xs lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e0d8] bg-[#faf9f6] px-4 py-3 rounded-t-2xl">
            <div className="flex items-center gap-2 text-xs font-bold text-[#14171f]">
              <GraduationCap className="h-4 w-4 text-[#9b1c24]" />
              <span>
                {activeSession ? activeSession.title : `${course.code} Dedicated Course Tutor`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {messages.some((m) => m.role === "assistant") && (
                <button
                  type="button"
                  onClick={() => {
                    const next = !conceptClear;
                    setConceptClear(next);
                    if (next) {
                      stopChoreography();
                      setExpression("encouraging");
                      setGesture("warm_nod");
                    } else {
                      setExpression("explaining");
                      setGesture("open_hands");
                    }
                  }}
                  className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-semibold transition ${
                    conceptClear
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                      : "border-[#dcd6cc] bg-white text-[#14171f] hover:border-emerald-400 hover:text-emerald-800"
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {conceptClear ? "Concept Clear ✓ (Re-open)" : "Mark Concept Clear"}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowScratchpad((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-semibold transition ${
                  showScratchpad
                    ? "border-[#9b1c24] bg-[#9b1c24] text-white"
                    : "border-[#dcd6cc] bg-white text-[#14171f] hover:border-[#9b1c24]/50"
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                {showScratchpad ? "Hide Scratchpad" : "Interactive Scratchpad"}
              </button>
              <span
                className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold border ${
                  lastFallbackUsed
                    ? "border-amber-300 bg-amber-50 text-amber-900"
                    : "border-[#e5e0d8] bg-white text-[#525866]"
                }`}
              >
                {lastModelUsed}
                {lastFallbackUsed ? " (fallback)" : ""}
              </span>
            </div>
          </div>

          {conceptClear && (
            <div className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-900">
              <span className="flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Concept Clear! {persona.name} says you&apos;re ready — or ask another follow-up anytime to go deeper.
              </span>
              <button
                type="button"
                onClick={() => setConceptClear(false)}
                className="text-[11px] font-semibold underline hover:text-emerald-700"
              >
                Continue Drilling
              </button>
            </div>
          )}

          {/* One-Click Starter Action Buttons */}
          <div className="flex flex-wrap gap-1.5 border-b border-[#efeae2] px-4 py-2.5">
            {starterActions.map((act) => (
              <button
                key={act.label}
                type="button"
                disabled={sending}
                onClick={() => sendTutorMessage(act.prompt, act.stage)}
                className="inline-flex items-center gap-1 rounded-xl border border-[#9b1c24]/25 bg-[#9b1c24]/5 px-2.5 py-1.5 text-[11px] font-semibold text-[#9b1c24] hover:bg-[#9b1c24]/10 disabled:opacity-45"
              >
                <Sparkles className="h-3 w-3" /> {act.label}
              </button>
            ))}
          </div>

          {/* Messages Stream */}
          <div className="flex-1 space-y-3 overflow-y-auto p-4 min-h-[340px] max-h-[520px]">
            {messages.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm font-bold text-[#14171f]">
                  Ready to master {selectedTopicObj ? selectedTopicObj.title : course.code}!
                </p>
                <p className="mx-auto mt-1 max-w-md text-xs text-[#525866]">
                  Choose a learning level and pick your matching resources above, then tap a starter button or ask your first question. {persona.name} ({persona.roleTitle}) teaches progressively and checks your understanding until it&apos;s crystal clear.
                </p>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[90%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                      m.role === "user"
                        ? "bg-[#14171f] text-white"
                        : "border border-[#e5e0d8] bg-[#faf9f6] text-[#14171f]"
                    }`}
                  >
                    {m.role === "assistant" ? (
                      <RichMathContent text={m.content} />
                    ) : (
                      <div className="whitespace-pre-wrap">{m.content}</div>
                    )}

                    {m.role === "assistant" && (
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#e5e0d8]/80 pt-2">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#525866] border border-[#e5e0d8]">
                            {m.tutor_expression}
                          </span>
                          {m.referenced_slides.map((sl, i) => (
                            <span
                              key={i}
                              className="inline-flex items-center gap-0.5 rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-900"
                            >
                              <FileText className="h-2.5 w-2.5" /> {sl}
                            </span>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedVoiceMsgId(m.id);
                            setVoiceAutoPlaySignal((s) => s + 1);
                          }}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#525866] hover:text-[#9b1c24]"
                          title="Play this explanation aloud with Pause & Rewind"
                        >
                          <Volume2 className="h-3 w-3" /> Play Voice
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {sending && (
              <div className="flex items-center gap-2 text-xs text-[#8c857b]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#9b1c24]" />
                {persona.name} is thinking through your selected slides, notes &amp; syllabus...
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {error && (
            <div className="mx-4 mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
              <span className="flex items-center gap-1.5 font-medium">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-700" />
                {error}
              </span>
              <div className="flex items-center gap-1.5">
                {prompt.trim() && (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() =>
                      sendTutorMessage(prompt, undefined, showScratchpad ? scratchpadText : undefined)
                    }
                    className="rounded-lg bg-[#9b1c24] px-2.5 py-1 text-[10px] font-bold text-white hover:bg-[#78131a]"
                  >
                    Retry
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2 py-1 text-[10px] font-semibold text-rose-900 hover:bg-rose-100"
                >
                  <Settings className="h-3 w-3" /> Switch Model
                </button>
              </div>
            </div>
          )}

          {/* Toggleable Interactive Code / Dry-Run / Math Scratchpad */}
          {showScratchpad && (
            <div className="mx-3.5 mb-2 rounded-2xl border border-[#dcd6cc] bg-[#faf9f6] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#525866]">
                    Scratchpad Mode:
                  </span>
                  {(
                    [
                      { id: "code", label: "C++ / Java Code" },
                      { id: "trace", label: "Dry-Run Trace" },
                      { id: "math", label: "Math / Mechanics" },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setScratchpadMode(m.id)}
                      className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold transition ${
                        scratchpadMode === m.id
                          ? "bg-[#14171f] text-white"
                          : "bg-white border border-[#e5e0d8] text-[#525866]"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                {scratchpadText.trim() && (
                  <button
                    type="button"
                    onClick={() => setScratchpadText("")}
                    className="text-[10px] font-semibold text-[#8c857b] hover:text-rose-700"
                  >
                    Clear
                  </button>
                )}
              </div>

              <textarea
                rows={5}
                value={scratchpadText}
                onChange={(e) => setScratchpadText(e.target.value)}
                placeholder={
                  scratchpadMode === "code"
                    ? "Paste C++ / Java / pseudocode snippet to verify logic, pointers, time complexity, and edge cases..."
                    : scratchpadMode === "trace"
                    ? "Paste your step-by-step dry-run table (stack/queue/DP table/recursion tree)..."
                    : "Write your step-by-step matrix reduction, eigenvalue algebra, reaction stoichiometry, or FBD equations..."
                }
                className="w-full rounded-xl border border-[#dcd6cc] bg-white p-2.5 font-mono text-xs text-[#14171f] focus:border-[#9b1c24] focus:outline-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] text-[#8c857b]">
                  Sending a message below also attaches this scratchpad automatically.
                </span>
                <button
                  type="button"
                  disabled={sending || !scratchpadText.trim()}
                  onClick={() =>
                    sendTutorMessage(
                      prompt.trim() ||
                        `Check my ${scratchpadMode} scratchpad line by line for logic bugs, sign slips, complexity, and edge cases.`,
                      undefined,
                      scratchpadText
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#78131a] disabled:opacity-45"
                >
                  <Sparkles className="h-3.5 w-3.5" /> Check Scratchpad Logic & Edge Cases
                </button>
              </div>
            </div>
          )}

          {/* Message Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendTutorMessage(prompt, undefined, showScratchpad ? scratchpadText : undefined);
            }}
            className="flex items-center gap-2 border-t border-[#e5e0d8] p-3.5"
          >
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={`Ask ${persona.name} about ${selectedTopicObj ? selectedTopicObj.title : course.code} or answer the checkpoint...`}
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
      </div>
    </div>
  );
}
