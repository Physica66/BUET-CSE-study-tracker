"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  Brain,
  Camera,
  Check,
  CheckCircle2,
  Eye,
  Layers,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { formatClientApiError } from "@/lib/gemini-errors";
import { RichMathContent } from "./RichMathContent";
import type {
  FeynmanCheckRecord,
  RecallCard,
  RecallRating,
  TopicAnalytics,
} from "@/lib/types";

interface TopicLearningToolsProps {
  mode: "feynman" | "recall";
  topic: TopicAnalytics;
  feynmanChecks: FeynmanCheckRecord[];
  recallCards: RecallCard[];
  geminiConfigured: boolean;
  onRefresh: () => void;
  onOpenSettings: () => void;
}

export function TopicLearningTools({
  mode,
  topic,
  feynmanChecks,
  recallCards,
  geminiConfigured,
  onRefresh,
  onOpenSettings,
}: TopicLearningToolsProps) {
  // Feynman state
  const [explanation, setExplanation] = useState("");
  const [evaluating, setEvaluating] = useState(false);
  const [digitizingFeynman, setDigitizingFeynman] = useState(false);
  const [feynmanDigitizeMeta, setFeynmanDigitizeMeta] = useState<string | null>(null);
  const [feynmanErr, setFeynmanErr] = useState<string | null>(null);

  // Recall card state
  const [showAddCard, setShowAddCard] = useState(false);
  const [frontInput, setFrontInput] = useState("");
  const [backInput, setBackInput] = useState("");
  const [generatingCards, setGeneratingCards] = useState(false);
  const [digitizingCards, setDigitizingCards] = useState(false);
  const [previewDigitizedCards, setPreviewDigitizedCards] = useState<
    Array<{ front: string; back: string }>
  >([]);
  const [digitizedSavedPath, setDigitizedSavedPath] = useState<string | null>(null);
  const [savingDigitizedCards, setSavingDigitizedCards] = useState(false);
  const [cardErr, setCardErr] = useState<string | null>(null);
  const [activeCardIdx, setActiveCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [ratingBusy, setRatingBusy] = useState(false);

  const nowSqliteUtc = new Date().toISOString().replace("T", " ").slice(0, 19);

  const sortedCards = useMemo(() => {
    return [...recallCards].sort((a, b) => a.next_review_at.localeCompare(b.next_review_at));
  }, [recallCards]);

  const dueCards = useMemo(
    () => sortedCards.filter((c) => c.next_review_at <= nowSqliteUtc),
    [sortedCards, nowSqliteUtc]
  );

  const studyDeck = dueCards.length > 0 ? dueCards : sortedCards;
  const currentCard = studyDeck[activeCardIdx % Math.max(1, studyDeck.length)] || null;

  async function handleDigitizeFeynmanPhoto(file: File | null) {
    if (!file) return;
    if (!geminiConfigured) {
      onOpenSettings();
      return;
    }
    setDigitizingFeynman(true);
    setFeynmanErr(null);
    setFeynmanDigitizeMeta(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/topics/${topic.id}/digitize-feynman`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Digitization failed");
      setExplanation((prev) =>
        prev.trim() ? `${prev.trim()}\n\n${data.digitized_text}` : data.digitized_text
      );
      const elems = Array.isArray(data.detected_elements)
        ? data.detected_elements.join(", ")
        : "";
      setFeynmanDigitizeMeta(
        `Digitized from ${data.saved_path}${elems ? ` (${elems})` : ""} — review/edit below then click Check!`
      );
    } catch (err) {
      setFeynmanErr(formatClientApiError(err, "Could not digitize handwritten image"));
    } finally {
      setDigitizingFeynman(false);
    }
  }

  async function handleDigitizeFlashcardsPhoto(file: File | null) {
    if (!file) return;
    if (!geminiConfigured) {
      onOpenSettings();
      return;
    }
    setDigitizingCards(true);
    setCardErr(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("auto_save", "false");
      const res = await fetch(`/api/topics/${topic.id}/recall-cards/from-image`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Flashcard digitization failed");
      setPreviewDigitizedCards(data.cards || []);
      setDigitizedSavedPath(data.saved_path || null);
      if (!data.cards?.length) {
        setCardErr("No distinct flashcards detected in that image — try a clearer photo.");
      }
    } catch (err) {
      setCardErr(formatClientApiError(err, "Could not digitize flashcards"));
    } finally {
      setDigitizingCards(false);
    }
  }

  async function handleSaveDigitizedCards() {
    if (previewDigitizedCards.length === 0) return;
    setSavingDigitizedCards(true);
    try {
      const res = await fetch(`/api/topics/${topic.id}/recall-cards/from-image`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cards: previewDigitizedCards }),
      });
      if (!res.ok) throw new Error("Failed to save digitized cards");
      setPreviewDigitizedCards([]);
      setDigitizedSavedPath(null);
      setActiveCardIdx(0);
      setFlipped(false);
      onRefresh();
    } catch (err) {
      setCardErr(formatClientApiError(err, "Save failed"));
    } finally {
      setSavingDigitizedCards(false);
    }
  }

  async function handleRunFeynman(e: React.FormEvent) {
    e.preventDefault();
    if (!explanation.trim()) return;
    if (!geminiConfigured) {
      onOpenSettings();
      return;
    }
    setEvaluating(true);
    setFeynmanErr(null);
    try {
      const res = await fetch(`/api/topics/${topic.id}/feynman`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ explanation: explanation.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Feynman evaluation failed");
      setExplanation("");
      onRefresh();
    } catch (err) {
      setFeynmanErr(formatClientApiError(err, "Feynman check error"));
    } finally {
      setEvaluating(false);
    }
  }

  async function handleAddCard(e: React.FormEvent) {
    e.preventDefault();
    if (!frontInput.trim() || !backInput.trim()) return;
    await fetch(`/api/topics/${topic.id}/recall-cards`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ front: frontInput.trim(), back: backInput.trim() }),
    });
    setFrontInput("");
    setBackInput("");
    setShowAddCard(false);
    onRefresh();
  }

  async function handleGenerateCards() {
    if (!geminiConfigured) {
      onOpenSettings();
      return;
    }
    setGeneratingCards(true);
    setCardErr(null);
    try {
      const res = await fetch(`/api/topics/${topic.id}/recall-cards/generate`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Card generation failed");
      setActiveCardIdx(0);
      setFlipped(false);
      onRefresh();
    } catch (err) {
      setCardErr(formatClientApiError(err, "Card generation error"));
    } finally {
      setGeneratingCards(false);
    }
  }

  async function handleRateCard(cardId: number, rating: Exclude<RecallRating, "new">) {
    setRatingBusy(true);
    try {
      await fetch(`/api/topics/${topic.id}/recall-cards/${cardId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating }),
      });
      setFlipped(false);
      setActiveCardIdx((prev) => prev + 1);
      onRefresh();
    } finally {
      setRatingBusy(false);
    }
  }

  async function handleDeleteCard(cardId: number) {
    await fetch(`/api/topics/${topic.id}/recall-cards/${cardId}`, { method: "DELETE" });
    setFlipped(false);
    onRefresh();
  }

  if (mode === "feynman") {
    const latest = feynmanChecks[0] || null;

    return (
      <div className="space-y-4">
        <form
          onSubmit={handleRunFeynman}
          className="rounded-xl border border-[#e5e0d8] bg-white p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="flex items-center gap-1.5 text-xs font-bold text-[#14171f]">
                <Brain className="h-4 w-4 text-[#9b1c24]" />
                Feynman Technique Check — Explain &ldquo;{topic.title}&rdquo; from Memory
              </h4>
              <p className="mt-0.5 text-[11px] text-[#525866]">
                Type from memory OR snap/upload a handwritten note photo (`PNG/JPG/WEBP/HEIC`) to digitize text, LaTeX math, and code traces first.
              </p>
            </div>
            <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[#9b1c24]/30 bg-[#9b1c24]/5 px-3 py-1.5 text-xs font-semibold text-[#9b1c24] hover:bg-[#9b1c24]/10">
              {digitizingFeynman ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Camera className="h-3.5 w-3.5" />
              )}
              <span>{digitizingFeynman ? "Digitizing..." : "Upload Handwritten Photo"}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/heic,.heic,.heif,image/*"
                className="hidden"
                disabled={digitizingFeynman}
                onChange={(e) => {
                  handleDigitizeFeynmanPhoto(e.target.files?.[0] || null);
                  e.target.value = "";
                }}
              />
            </label>
          </div>

          {feynmanDigitizeMeta && (
            <p className="rounded-lg bg-emerald-50 px-3 py-1.5 text-[11px] font-medium text-emerald-800">
              {feynmanDigitizeMeta}
            </p>
          )}

          <textarea
            rows={4}
            required
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            placeholder="Write your explanation in your own words: core intuition, key steps/proofs, complexity or conditions, and edge cases..."
            className="w-full rounded-xl border border-[#dcd6cc] bg-[#faf9f6] p-3 text-xs text-[#14171f] focus:border-[#9b1c24] focus:bg-white focus:outline-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            {feynmanErr ? (
              <span className="text-xs font-medium text-rose-700">{feynmanErr}</span>
            ) : (
              <span className="text-[11px] text-[#8c857b]">
                Evaluated by <code className="font-mono">gemini-4-hydrogen</code> against your syllabus & slides
              </span>
            )}
            <button
              type="submit"
              disabled={evaluating || !explanation.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#78131a] disabled:opacity-45"
            >
              {evaluating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {evaluating ? "Evaluating..." : "Check My Explanation"}
            </button>
          </div>
        </form>

        {latest && (
          <div className="rounded-xl border border-[#e5e0d8] bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#efeae2] pb-2.5">
              <div>
                <p className="text-xs font-bold text-[#14171f]">Latest Feynman Audit</p>
                <p className="text-xs text-[#525866]">{latest.feedback.verdict}</p>
              </div>
              <div
                className={`rounded-xl px-3 py-1.5 text-center font-mono text-sm font-bold ${
                  latest.score >= 80
                    ? "bg-emerald-100 text-emerald-900"
                    : latest.score >= 60
                    ? "bg-amber-100 text-amber-900"
                    : "bg-rose-100 text-rose-900"
                }`}
              >
                {latest.score}/100
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {latest.feedback.strong_points.length > 0 && (
                <div className="rounded-xl bg-emerald-50/70 p-3 text-xs">
                  <p className="flex items-center gap-1 font-bold text-emerald-900">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Nailed It
                  </p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-emerald-950">
                    {latest.feedback.strong_points.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}

              {(latest.feedback.missing_steps.length > 0 ||
                latest.feedback.misconceptions.length > 0) && (
                <div className="rounded-xl bg-rose-50/70 p-3 text-xs">
                  <p className="flex items-center gap-1 font-bold text-rose-900">
                    <AlertCircle className="h-3.5 w-3.5" /> Missing Steps & Misconceptions
                  </p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-rose-950">
                    {latest.feedback.misconceptions.map((m, i) => (
                      <li key={`m-${i}`}>
                        <strong>Misconception:</strong> {m}
                      </li>
                    ))}
                    {latest.feedback.missing_steps.map((s, i) => (
                      <li key={`s-${i}`}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {latest.feedback.edge_cases.length > 0 && (
              <div className="rounded-xl bg-amber-50/70 p-3 text-xs">
                <p className="font-bold text-amber-900">BUET Exam Edge Cases to Remember</p>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-amber-950">
                  {latest.feedback.edge_cases.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="rounded-xl border border-[#efeae2] bg-[#faf9f6] p-3 text-xs">
              <p className="font-bold text-[#14171f]">Gold-Standard Refined Explanation</p>
              <div className="mt-1 leading-relaxed text-[#525866]">
                <RichMathContent text={latest.feedback.refined_explanation} />
              </div>
            </div>

            {feynmanChecks.length > 1 && (
              <p className="text-[11px] text-[#8c857b]">
                Attempt history ({feynmanChecks.length} total):{" "}
                {feynmanChecks
                  .slice(0, 5)
                  .map((c) => `${c.score}%`)
                  .join(" ← ")}
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  // MODE === "recall"
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-[#9b1c24]" />
          <h4 className="text-xs font-bold uppercase tracking-wide text-[#14171f]">
            Active-Recall Cards
          </h4>
          <span className="rounded-full bg-amber-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-900">
            {dueCards.length} due · {recallCards.length} total
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#9b1c24]/30 bg-[#9b1c24]/5 px-3 py-1.5 text-xs font-semibold text-[#9b1c24] hover:bg-[#9b1c24]/10">
            {digitizingCards ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Camera className="h-3.5 w-3.5" />
            )}
            <span>{digitizingCards ? "Digitizing..." : "From Handwritten Photo"}</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/heic,.heic,.heif,image/*"
              className="hidden"
              disabled={digitizingCards}
              onChange={(e) => {
                handleDigitizeFlashcardsPhoto(e.target.files?.[0] || null);
                e.target.value = "";
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => setShowAddCard((v) => !v)}
            className="inline-flex items-center gap-1 rounded-xl border border-[#dcd6cc] bg-white px-3 py-1.5 text-xs font-semibold text-[#14171f] hover:bg-[#f2efe9]"
          >
            <Plus className="h-3.5 w-3.5" /> Add Card
          </button>
          <button
            type="button"
            onClick={handleGenerateCards}
            disabled={generatingCards}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#78131a] disabled:opacity-50"
          >
            {generatingCards ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {generatingCards ? "Generating..." : "Generate Cards (Gemini 4 Hydrogen)"}
          </button>
        </div>
      </div>

      {cardErr && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">{cardErr}</p>}

      {/* Preview Digitized Flashcards from Handwritten Photo */}
      {previewDigitizedCards.length > 0 && (
        <div className="rounded-xl border border-[#9b1c24]/30 bg-white p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-[#14171f]">
                Extracted {previewDigitizedCards.length} Digital Flashcards (LaTeX Ready)
              </p>
              {digitizedSavedPath && (
                <p className="text-[10px] text-[#8c857b]">Original saved to {digitizedSavedPath}</p>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleSaveDigitizedCards}
                disabled={savingDigitizedCards}
                className="inline-flex items-center gap-1 rounded-lg bg-[#9b1c24] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#78131a] disabled:opacity-50"
              >
                {savingDigitizedCards ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                Save All ({previewDigitizedCards.length}) to Deck
              </button>
              <button
                type="button"
                onClick={() => setPreviewDigitizedCards([])}
                className="rounded-lg p-1 text-[#8c857b] hover:bg-[#f2efe9]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {previewDigitizedCards.map((c, idx) => (
              <div key={idx} className="rounded-lg border border-[#efeae2] bg-[#faf9f6] p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold text-[#9b1c24]">
                    CARD #{idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewDigitizedCards((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-[10px] text-[#8c857b] hover:text-rose-700"
                  >
                    Remove
                  </button>
                </div>
                <input
                  type="text"
                  value={c.front}
                  onChange={(e) =>
                    setPreviewDigitizedCards((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, front: e.target.value } : item))
                    )
                  }
                  className="w-full rounded border border-[#dcd6cc] bg-white px-2.5 py-1.5 text-xs font-semibold"
                />
                <textarea
                  rows={2}
                  value={c.back}
                  onChange={(e) =>
                    setPreviewDigitizedCards((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, back: e.target.value } : item))
                    )
                  }
                  className="w-full rounded border border-[#dcd6cc] bg-white p-2 text-xs"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {showAddCard && (
        <form
          onSubmit={handleAddCard}
          className="rounded-xl border border-[#e5e0d8] bg-white p-3.5 space-y-2.5"
        >
          <input
            type="text"
            required
            value={frontInput}
            onChange={(e) => setFrontInput(e.target.value)}
            placeholder="Front (Question / Concept prompt, e.g. 'Why is Build-Max-Heap O(n) instead of O(n log n)?')"
            className="w-full rounded-lg border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
          />
          <textarea
            rows={2}
            required
            value={backInput}
            onChange={(e) => setBackInput(e.target.value)}
            placeholder="Back (Concise exam-ready answer / formula / proof key)..."
            className="w-full rounded-lg border border-[#dcd6cc] bg-[#faf9f6] p-2.5 text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddCard(false)}
              className="rounded-lg border border-[#dcd6cc] px-3 py-1 text-xs font-semibold text-[#525866]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#14171f] px-3.5 py-1 text-xs font-semibold text-white"
            >
              Save Card
            </button>
          </div>
        </form>
      )}

      {/* Interactive Flip-Card Reviewer */}
      {currentCard ? (
        <div className="rounded-2xl border border-[#e5e0d8] bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between text-[11px] text-[#8c857b]">
            <span className="font-mono font-semibold">
              {dueCards.length > 0 ? "DUE FOR REVIEW" : "PRACTICE DECK"} · Card{" "}
              {(activeCardIdx % studyDeck.length) + 1}/{studyDeck.length}
            </span>
            <span className="font-mono">
              Reviewed ×{currentCard.review_count} · Last: {currentCard.last_rating}
            </span>
          </div>

          <div className="min-h-[110px] rounded-xl bg-[#faf9f6] p-4">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#9b1c24]">
              Question / Prompt
            </p>
            <div className="mt-1.5 text-sm font-semibold leading-relaxed text-[#14171f]">
              <RichMathContent text={currentCard.front} />
            </div>

            {flipped && (
              <div className="mt-4 border-t border-[#e5e0d8] pt-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                  Answer
                </p>
                <div className="mt-1 text-xs leading-relaxed text-[#14171f]">
                  <RichMathContent text={currentCard.back} />
                </div>
              </div>
            )}
          </div>

          {!flipped ? (
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setActiveCardIdx((i) => i + 1)}
                className="inline-flex items-center gap-1 rounded-xl border border-[#dcd6cc] px-3 py-2 text-xs font-semibold text-[#525866] hover:bg-[#f2efe9]"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Skip
              </button>
              <button
                type="button"
                onClick={() => setFlipped(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#14171f] px-4 py-2 text-xs font-semibold text-white hover:bg-black"
              >
                <Eye className="h-3.5 w-3.5" /> Reveal Answer
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  { id: "again", label: "Again", sub: "10 min", cls: "border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100" },
                  { id: "hard", label: "Hard", sub: "~12h", cls: "border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100" },
                  { id: "good", label: "Good", sub: "2+ days", cls: "border-sky-200 bg-sky-50 text-sky-900 hover:bg-sky-100" },
                  { id: "easy", label: "Easy", sub: "5+ days", cls: "border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100" },
                ] as const
              ).map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  disabled={ratingBusy}
                  onClick={() => handleRateCard(currentCard.id, btn.id)}
                  className={`flex flex-col items-center rounded-xl border py-2 text-xs font-bold transition ${btn.cls}`}
                >
                  <span>{btn.label}</span>
                  <span className="text-[10px] font-normal opacity-80">{btn.sub}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-[#dcd6cc] bg-white/70 p-6 text-center text-xs text-[#8c857b]">
          No active-recall cards for this topic yet. Add cards manually or generate them from your slides & YouTube summary notes with Gemini 4 Hydrogen.
        </p>
      )}

      {/* Compact All-Cards List */}
      {sortedCards.length > 0 && (
        <details className="rounded-xl border border-[#e5e0d8] bg-white px-3.5 py-2.5 text-xs">
          <summary className="cursor-pointer font-semibold text-[#525866]">
            Manage All {sortedCards.length} Cards
          </summary>
          <div className="mt-2.5 space-y-1.5">
            {sortedCards.map((c) => {
              const isDue = c.next_review_at <= nowSqliteUtc;
              return (
                <div
                  key={c.id}
                  className="flex items-start justify-between gap-2 rounded-lg border border-[#efeae2] bg-[#faf9f6] p-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-[#14171f]">
                      <RichMathContent text={c.front} inline />
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#525866]">
                      <RichMathContent text={c.back} inline />
                    </div>
                    <p className="mt-1 font-mono text-[10px] text-[#8c857b]">
                      {isDue ? "Due now" : `Next: ${c.next_review_at.slice(0, 10)}`} · {c.last_rating}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteCard(c.id)}
                    className="rounded p-1 text-[#8c857b] hover:bg-rose-50 hover:text-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </details>
      )}
    </div>
  );
}
