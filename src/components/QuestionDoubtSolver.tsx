"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  MessageCircleQuestion,
  Paperclip,
  RotateCcw,
  Send,
  Settings,
  Sparkles,
  Volume2,
} from "lucide-react";
import { AnimeNerdAvatar } from "./AnimeNerdAvatar";
import { RichMathContent } from "./RichMathContent";
import { TopicResourcePicker } from "./TopicResourcePicker";
import { VoicePlaybackBar } from "./VoicePlaybackBar";
import type { CourseVoiceProfile } from "@/lib/course-personas";
import { formatClientApiError } from "@/lib/gemini-errors";
import {
  classifyAnimeNerdExpression,
  splitSpeechSegments,
  type SpeechSegment,
} from "@/lib/speech-teaching";
import type {
  AnimeNerdExpression,
  AnimePersona,
  Material,
  QuestionDoubtThread,
  TermFinalQuestion,
  TopicAnalytics,
} from "@/lib/types";

interface QuestionDoubtSolverProps {
  question: TermFinalQuestion;
  topics?: TopicAnalytics[];
  materials?: Material[];
  includeSeniorArchive?: boolean;
  onToggleSeniorArchive?: (next: boolean) => void;
  geminiConfigured: boolean;
  onOpenSettings: () => void;
}

const QUICK_DOUBTS = [
  "Why does this key step work intuitively?",
  "Walk me through a tiny concrete dry-run example.",
  "What edge case or trap do BUET students usually miss here?",
  "Give me a 1-line check to confirm I understood this.",
];

export function QuestionDoubtSolver({
  question,
  topics = [],
  materials = [],
  includeSeniorArchive = false,
  onToggleSeniorArchive,
  geminiConfigured,
  onOpenSettings,
}: QuestionDoubtSolverProps) {
  const [thread, setThread] = useState<QuestionDoubtThread | null>(null);
  const [loading, setLoading] = useState(true);
  const [persona, setPersona] = useState<AnimePersona>("male");
  const [expression, setExpression] = useState<AnimeNerdExpression>("focused_glasses");
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastModelUsed, setLastModelUsed] = useState<string | null>(null);
  const [lastFallbackUsed, setLastFallbackUsed] = useState(false);
  const [showResourcePicker, setShowResourcePicker] = useState(false);
  const [selectedResourceIds, setSelectedResourceIds] = useState<number[]>([]);

  const doubtVoiceProfile: CourseVoiceProfile = useMemo(
    () =>
      persona === "male"
        ? {
            courseCode: "DOUBT-KENJI",
            gender: "male",
            pitch: 1.0,
            baseRate: 1.02,
            preferredVoiceKeywords: ["Daniel", "Aaron", "Arthur", "Alex"],
            voiceLabel: "Kenji (Male)",
          }
        : {
            courseCode: "DOUBT-AOI",
            gender: "female",
            pitch: 1.12,
            baseRate: 1.02,
            preferredVoiceKeywords: ["Samantha", "Karen", "Moira", "Tessa"],
            voiceLabel: "Aoi (Female)",
          },
    [persona]
  );

  // Voice playback & dynamic expression choreography state
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [selectedVoiceMsgIdx, setSelectedVoiceMsgIdx] = useState<number | null>(null);
  const [voiceAutoPlaySignal, setVoiceAutoPlaySignal] = useState(0);
  const choreographyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopChoreography = useCallback(() => {
    if (choreographyTimerRef.current) {
      clearTimeout(choreographyTimerRef.current);
      choreographyTimerRef.current = null;
    }
  }, []);

  const runExpressionChoreography = useCallback(
    (replyText: string, finalExpr: AnimeNerdExpression) => {
      stopChoreography();
      const segs = splitSpeechSegments(replyText);
      if (segs.length <= 1) {
        setExpression(finalExpr);
        return;
      }

      const maxBeats = Math.min(segs.length, 6);
      let step = 0;

      const tick = () => {
        if (step >= maxBeats) {
          setExpression(finalExpr);
          choreographyTimerRef.current = null;
          return;
        }
        const seg = segs[step];
        const nextExpr = classifyAnimeNerdExpression(seg.displayText, step, segs.length);
        setExpression(nextExpr);
        step += 1;
        choreographyTimerRef.current = setTimeout(tick, 1750);
      };

      tick();
    },
    [stopChoreography]
  );

  // Dynamic thinking animation while waiting for Gemini response
  useEffect(() => {
    if (!sending) return;
    stopChoreography();
    setExpression("thinking");
    let flip = false;
    const id = setInterval(() => {
      flip = !flip;
      setExpression(flip ? "focused_glasses" : "thinking");
    }, 1600);
    return () => clearInterval(id);
  }, [sending, stopChoreography]);

  // Cleanup choreography timer on unmount
  useEffect(() => {
    return () => stopChoreography();
  }, [stopChoreography]);

  const loadThread = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/questions/${question.id}/doubt`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        const t: QuestionDoubtThread | null = data.thread || null;
        setThread(t);
        if (t) {
          setPersona(t.persona || "male");
          const msgs = t.messages || [];
          const lastAi = [...msgs].reverse().find((m) => m.role === "assistant");
          if (lastAi?.model_used) {
            setLastModelUsed(lastAi.model_used);
            setLastFallbackUsed(Boolean(lastAi.fallback_used));
          }
          if (t.status === "resolved") {
            setExpression("encouraging");
          } else if (lastAi?.expression) {
            setExpression(lastAi.expression);
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }, [question.id]);

  useEffect(() => {
    loadThread();
  }, [loadThread]);

  async function handleSelectPersona(nextPersona: AnimePersona) {
    setPersona(nextPersona);
    setExpression("focused_glasses");
    if (thread) {
      await fetch(`/api/questions/${question.id}/doubt`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ persona: nextPersona }),
      });
    }
  }

  async function handleAskDoubt(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    if (!geminiConfigured) {
      onOpenSettings();
      return;
    }

    // Preserve the question in the input box so the user never has to retype on 503/429 failure
    setInput(trimmed);
    setSending(true);
    setError(null);
    stopChoreography();

    try {
      const res = await fetch(`/api/questions/${question.id}/doubt`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          persona,
          selected_material_ids: selectedResourceIds,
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

      const nextThread: QuestionDoubtThread = data.thread;
      setThread(nextThread);
      setSelectedVoiceMsgIdx(null);
      if (data.model_used) {
        setLastModelUsed(data.model_used);
        setLastFallbackUsed(Boolean(data.fallback_used));
      }
      setInput("");

      const latestAi = [...(nextThread.messages || [])]
        .reverse()
        .find((m) => m.role === "assistant");
      const finalExpr: AnimeNerdExpression = data.latestExpression || "checking_understanding";
      if (latestAi) {
        runExpressionChoreography(latestAi.content, finalExpr);
      } else {
        setExpression(finalExpr);
      }
    } catch (err) {
      setError(
        formatClientApiError(
          err,
          "Model is experiencing high demand right now; please retry or switch models in Settings."
        )
      );
      setExpression("checking_understanding");
    } finally {
      setSending(false);
    }
  }

  async function handleToggleResolved(action: "concept_clear" | "reopen") {
    stopChoreography();
    const res = await fetch(`/api/questions/${question.id}/doubt`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (res.ok) {
      const data = await res.json();
      setThread(data.thread);
      setExpression(action === "concept_clear" ? "encouraging" : "checking_understanding");
    }
  }

  const isResolved = thread?.status === "resolved";
  const messages = useMemo(() => thread?.messages || [], [thread?.messages]);

  const activeVoiceMessage = useMemo(() => {
    if (
      selectedVoiceMsgIdx !== null &&
      messages[selectedVoiceMsgIdx] &&
      messages[selectedVoiceMsgIdx].role === "assistant"
    ) {
      return messages[selectedVoiceMsgIdx];
    }
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant") return messages[i];
    }
    return null;
  }, [messages, selectedVoiceMsgIdx]);

  const activeVoiceTotal = useMemo(
    () => (activeVoiceMessage ? splitSpeechSegments(activeVoiceMessage.content).length : 0),
    [activeVoiceMessage]
  );

  const handleVoiceSegmentChange = useCallback(
    (seg: SpeechSegment, playing: boolean) => {
      if (playing) stopChoreography();
      const dynamicExpr = classifyAnimeNerdExpression(
        seg.displayText,
        seg.index,
        Math.max(1, activeVoiceTotal)
      );
      setExpression(dynamicExpr);
    },
    [stopChoreography, activeVoiceTotal]
  );

  return (
    <div className="rounded-2xl border border-[#e5e0d8] bg-[#faf9f6] p-3.5 sm:p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <MessageCircleQuestion className="h-4 w-4 text-[#9b1c24]" />
          <h4 className="text-xs font-bold text-[#14171f]">
            Anime Nerd Doubt-Solver ({persona === "male" ? "Kenji" : "Aoi"})
          </h4>
          {lastModelUsed && (
            <span
              className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                lastFallbackUsed
                  ? "border-amber-300 bg-amber-50 text-amber-900"
                  : "border-[#e5e0d8] bg-white text-[#525866]"
              }`}
            >
              {lastModelUsed}
              {lastFallbackUsed ? " (fallback)" : ""}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {isResolved ? (
            <button
              type="button"
              onClick={() => handleToggleResolved("reopen")}
              className="inline-flex items-center gap-1 rounded-xl border border-[#dcd6cc] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#525866] hover:text-[#14171f]"
            >
              <RotateCcw className="h-3 w-3" /> Re-open Doubt
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleToggleResolved("concept_clear")}
              disabled={!thread && messages.length === 0}
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-40"
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> Concept Clear
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-3.5 md:grid-cols-12">
        {/* Left: Anime Nerd Character + Live Voice Playback */}
        <div className="space-y-2.5 md:col-span-4">
          <AnimeNerdAvatar
            persona={persona}
            expression={expression}
            isSpeaking={isSpeaking}
            resolved={isResolved}
            onSelectPersona={handleSelectPersona}
            onPreviewExpression={(e) => {
              stopChoreography();
              setExpression(e);
            }}
          />

          {activeVoiceMessage && (
            <VoicePlaybackBar
              text={activeVoiceMessage.content}
              label={`${persona === "male" ? "Kenji" : "Aoi"} Voice`}
              compact
              voiceProfile={doubtVoiceProfile}
              autoPlaySignal={voiceAutoPlaySignal}
              onSegmentChange={handleVoiceSegmentChange}
              onSpeakingChange={setIsSpeaking}
            />
          )}
        </div>

        {/* Right: Multi-Turn Doubt Loop */}
        <div className="flex flex-col justify-between rounded-2xl border border-[#e5e0d8] bg-white p-3 md:col-span-8">
          {isResolved && (
            <div className="mb-2.5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              Concept Clear! {persona === "male" ? "Kenji" : "Aoi"} marked this question&apos;s doubt resolved. Ask anything below if another question pops up.
            </div>
          )}

          {/* Optional Topic Resource Selector for Doubt Context */}
          {materials.length > 0 && (
            <div className="mb-2">
              <button
                type="button"
                onClick={() => setShowResourcePicker((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition ${
                  selectedResourceIds.length > 0 || showResourcePicker
                    ? "border-[#9b1c24]/40 bg-[#9b1c24]/5 text-[#9b1c24]"
                    : "border-[#e5e0d8] bg-[#faf9f6] text-[#525866]"
                }`}
              >
                <Paperclip className="h-3 w-3" />
                {showResourcePicker
                  ? "Hide Attached Topic Resources"
                  : `Attach Slides / Notes (${selectedResourceIds.length})`}
              </button>
              {showResourcePicker && (
                <div className="mt-2">
                  <TopicResourcePicker
                    topics={topics}
                    activeTopicId={question.topic_id}
                    materials={materials}
                    selectedMaterialIds={selectedResourceIds}
                    onChangeSelectedMaterialIds={setSelectedResourceIds}
                    includeSeniorArchive={includeSeniorArchive}
                    onToggleSeniorArchive={onToggleSeniorArchive}
                    compact
                  />
                </div>
              )}
            </div>
          )}

          {/* Quick Doubt Starters */}
          <div className="mb-2.5 flex flex-wrap gap-1.5">
            {QUICK_DOUBTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={sending}
                onClick={() => handleAskDoubt(prompt)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#e5e0d8] bg-[#faf9f6] px-2 py-1 text-[10px] font-semibold text-[#525866] hover:border-[#9b1c24]/40 hover:text-[#9b1c24] disabled:opacity-45"
              >
                <Sparkles className="h-2.5 w-2.5 text-[#9b1c24]" /> {prompt}
              </button>
            ))}
          </div>

          {/* Chat Thread */}
          <div className="mb-2.5 max-h-72 min-h-[120px] space-y-2.5 overflow-y-auto pr-1">
            {loading ? (
              <div className="flex items-center justify-center py-8 text-xs text-[#8c857b]">
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> Loading doubt thread...
              </div>
            ) : messages.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#e5e0d8] bg-[#faf9f6] p-4 text-center text-xs text-[#525866]">
                Stuck on a proof step, recurrence, sign flip, or edge case in{" "}
                <strong>
                  {question.year} {question.question_part}
                </strong>
                ? Ask {persona === "male" ? "Kenji" : "Aoi"} until it clicks, then hit{" "}
                <strong>Concept Clear</strong>!
              </div>
            ) : (
              messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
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
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#e5e0d8]/70 pt-1.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-[9px] font-mono uppercase tracking-wide text-[#8c857b]">
                          <span>
                            {persona === "male" ? "Kenji" : "Aoi"}
                            {m.expression ? ` · ${m.expression.replace("_", " ")}` : ""}
                          </span>
                          {m.model_used && (
                            <span
                              className={`rounded px-1 py-0.2 ${
                                m.fallback_used
                                  ? "bg-amber-100 text-amber-900"
                                  : "bg-white text-[#525866]"
                              }`}
                            >
                              {m.model_used}
                              {m.fallback_used ? " (fallback)" : ""}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedVoiceMsgIdx(idx);
                            setVoiceAutoPlaySignal((s) => s + 1);
                          }}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#525866] hover:text-[#9b1c24]"
                          title="Read this reply aloud with Pause & Rewind"
                        >
                          <Volume2 className="h-3 w-3" /> Play
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {sending && (
              <div className="flex items-center gap-1.5 text-[11px] text-[#8c857b]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#9b1c24]" />
                {persona === "male" ? "Kenji" : "Aoi"} is thinking through your doubt...
              </div>
            )}
          </div>

          {error && (
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-900">
              <span className="flex items-center gap-1.5 font-medium">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-700" />
                {error}
              </span>
              <div className="flex items-center gap-1.5">
                {input.trim() && (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => handleAskDoubt(input)}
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

          {/* Doubt Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAskDoubt(input);
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Ask ${persona === "male" ? "Kenji" : "Aoi"} what still feels fuzzy...`}
              className="flex-1 rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center gap-1 rounded-xl bg-[#9b1c24] px-3 py-2 text-xs font-semibold text-white hover:bg-[#78131a] disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" /> Ask
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
