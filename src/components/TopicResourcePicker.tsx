"use client";

import React, { useMemo, useState } from "react";
import {
  Archive,
  BookOpen,
  CheckSquare,
  FileText,
  GraduationCap,
  Paperclip,
  Sigma,
  Square,
  Youtube,
} from "lucide-react";
import type { Material, TopicAnalytics } from "@/lib/types";

interface TopicResourcePickerProps {
  topics: TopicAnalytics[];
  activeTopicId?: number | null;
  activeTopicIds?: number[];
  materials: Material[];
  selectedMaterialIds: number[];
  onChangeSelectedMaterialIds: (ids: number[]) => void;
  includeSeniorArchive: boolean;
  onToggleSeniorArchive?: (next: boolean) => void;
  includeFormulas?: boolean;
  onToggleFormulas?: (next: boolean) => void;
  includeYoutubeSummary?: boolean;
  onToggleYoutubeSummary?: (next: boolean) => void;
  formulasCount?: number;
  hasYoutubeSummary?: boolean;
  compact?: boolean;
  onTeachSelected?: () => void;
}

const STOP_WORDS = new Set([
  "and",
  "the",
  "for",
  "with",
  "into",
  "from",
  "basic",
  "basics",
  "introduction",
  "intro",
  "part",
  "chapter",
  "using",
]);

function isSlideMaterial(m: Material): boolean {
  return m.kind === "slide" || m.archive_category === "slides";
}

function isQuestionBankMaterial(m: Material): boolean {
  return (
    m.kind === "question_paper" ||
    m.archive_category === "tf_questions" ||
    m.archive_category === "ct_questions" ||
    m.archive_category === "quiz" ||
    m.archive_category === "offlines" ||
    m.archive_category === "onlines" ||
    m.archive_category === "practice_problems"
  );
}

function isHandwrittenOrNote(m: Material): boolean {
  return m.kind === "handwritten_note" || m.archive_category === "notes";
}

export function matchResourcesForTopics(
  materials: Material[],
  targetTopics: TopicAnalytics[],
  includeSeniorArchive: boolean
): Array<{ material: Material; matchReason: "linked" | "keyword" | "course_bank" }> {
  const pool = materials.filter(
    (m) => includeSeniorArchive || m.source_scope !== "senior_archive"
  );

  if (targetTopics.length === 0) {
    return pool.slice(0, 60).map((m) => ({
      material: m,
      matchReason: isQuestionBankMaterial(m) ? "course_bank" : "linked",
    }));
  }

  const targetIdSet = new Set(targetTopics.map((t) => t.id));
  const keywords = Array.from(
    new Set(
      targetTopics
        .flatMap((t) =>
          `${t.title} ${t.module_group}`
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, " ")
            .split(/\s+/)
        )
        .filter((w) => w.length >= 3 && !STOP_WORDS.has(w))
    )
  );

  const matched: Array<{
    material: Material;
    matchReason: "linked" | "keyword" | "course_bank";
    rank: number;
  }> = [];

  for (const m of pool) {
    if (m.topic_id && targetIdSet.has(m.topic_id)) {
      matched.push({ material: m, matchReason: "linked", rank: 100 });
      continue;
    }

    const hay = `${m.title} ${m.file_path} ${m.ai_summary || ""} ${m.instructor_tag || ""}`.toLowerCase();
    let kwScore = 0;
    for (const kw of keywords) {
      if (hay.includes(kw)) kwScore += kw.length >= 5 ? 3 : 2;
    }
    if (kwScore >= 2) {
      matched.push({ material: m, matchReason: "keyword", rank: 50 + kwScore });
      continue;
    }

    // Course-level question banks, CTs, lab quizzes, and merged slides remain handy for any topic
    if (
      isQuestionBankMaterial(m) ||
      /merged|course\s*review|course\s*outline/i.test(m.title)
    ) {
      matched.push({ material: m, matchReason: "course_bank", rank: 20 });
    }
  }

  matched.sort((a, b) => {
    if (b.rank !== a.rank) return b.rank - a.rank;
    // Current batch prioritized above senior archive
    const aCur = a.material.source_scope === "senior_archive" ? 0 : 1;
    const bCur = b.material.source_scope === "senior_archive" ? 0 : 1;
    return bCur - aCur;
  });

  return matched.slice(0, 60).map(({ material, matchReason }) => ({
    material,
    matchReason,
  }));
}

export function TopicResourcePicker({
  topics,
  activeTopicId = null,
  activeTopicIds,
  materials,
  selectedMaterialIds,
  onChangeSelectedMaterialIds,
  includeSeniorArchive,
  onToggleSeniorArchive,
  includeFormulas = true,
  onToggleFormulas,
  includeYoutubeSummary = true,
  onToggleYoutubeSummary,
  formulasCount = 0,
  hasYoutubeSummary = false,
  compact = false,
  onTeachSelected,
}: TopicResourcePickerProps) {
  const [filterText, setFilterText] = useState("");

  const targetTopics = useMemo(() => {
    if (activeTopicIds && activeTopicIds.length > 0) {
      const set = new Set(activeTopicIds);
      return topics.filter((t) => set.has(t.id));
    }
    if (activeTopicId) {
      const found = topics.find((t) => t.id === activeTopicId);
      return found ? [found] : [];
    }
    return [];
  }, [topics, activeTopicId, activeTopicIds]);

  const hiddenSeniorCount = useMemo(() => {
    if (includeSeniorArchive) return 0;
    return materials.filter((m) => m.source_scope === "senior_archive").length;
  }, [materials, includeSeniorArchive]);

  const matchedItems = useMemo(
    () => matchResourcesForTopics(materials, targetTopics, includeSeniorArchive),
    [materials, targetTopics, includeSeniorArchive]
  );

  const visibleItems = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return matchedItems;
    return matchedItems.filter(({ material }) =>
      `${material.title} ${material.instructor_tag || ""} ${material.archive_category || ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [matchedItems, filterText]);

  const selectedSet = useMemo(() => new Set(selectedMaterialIds), [selectedMaterialIds]);

  function toggleOne(id: number) {
    if (selectedSet.has(id)) {
      onChangeSelectedMaterialIds(selectedMaterialIds.filter((x) => x !== id));
    } else {
      onChangeSelectedMaterialIds([...selectedMaterialIds, id]);
    }
  }

  function applyPreset(preset: "all" | "slides" | "qbanks" | "notes" | "clear") {
    if (preset === "clear") {
      onChangeSelectedMaterialIds([]);
      return;
    }
    const ids = matchedItems
      .filter(({ material }) => {
        if (preset === "all") return true;
        if (preset === "slides") return isSlideMaterial(material);
        if (preset === "qbanks") return isQuestionBankMaterial(material);
        if (preset === "notes") return isHandwrittenOrNote(material);
        return false;
      })
      .slice(0, 6)
      .map(({ material }) => material.id);
    onChangeSelectedMaterialIds(ids);
  }

  return (
    <div
      className={`rounded-2xl border border-[#e5e0d8] bg-[#faf9f6] ${
        compact ? "p-3 space-y-2" : "p-3.5 space-y-2.5"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Paperclip className="h-3.5 w-3.5 text-[#9b1c24]" />
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#14171f]">
            Topic Resource Selector ({selectedMaterialIds.length} selected)
          </span>
          {targetTopics.length === 1 && (
            <span className="rounded-md bg-[#9b1c24]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#9b1c24]">
              {targetTopics[0].title}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {onToggleSeniorArchive && (
            <button
              type="button"
              onClick={() => onToggleSeniorArchive(!includeSeniorArchive)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-semibold transition ${
                includeSeniorArchive
                  ? "border-amber-400 bg-amber-100 text-amber-950"
                  : "border-[#dcd6cc] bg-white text-[#525866] hover:bg-[#f2efe9]"
              }`}
            >
              <Archive className="h-3 w-3" />
              [Senior Archive]: {includeSeniorArchive ? "ON" : `OFF${hiddenSeniorCount ? ` (${hiddenSeniorCount})` : ""}`}
            </button>
          )}

          {onTeachSelected && (
            <button
              type="button"
              onClick={onTeachSelected}
              className="inline-flex items-center gap-1 rounded-lg bg-[#9b1c24] px-2.5 py-1 text-[10px] font-bold text-white hover:bg-[#78131a]"
            >
              <GraduationCap className="h-3 w-3" /> Teach Selected in Course Tutor →
            </button>
          )}
        </div>
      </div>

      {/* Quick Resource Toggles */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: "all", label: `All Matching (${Math.min(matchedItems.length, 6)})` },
            { id: "slides", label: "Slides Only" },
            { id: "qbanks", label: "Question Banks Only" },
            { id: "notes", label: "Handwritten Notes Only" },
            { id: "clear", label: "Clear" },
          ] as const
        ).map((btn) => (
          <button
            key={btn.id}
            type="button"
            onClick={() => applyPreset(btn.id)}
            className="rounded-lg border border-[#dcd6cc] bg-white px-2 py-1 text-[10px] font-semibold text-[#14171f] hover:border-[#9b1c24]/50 hover:text-[#9b1c24]"
          >
            {btn.label}
          </button>
        ))}

        {onToggleFormulas && (
          <button
            type="button"
            onClick={() => onToggleFormulas(!includeFormulas)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition ${
              includeFormulas
                ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                : "border-[#dcd6cc] bg-white text-[#8c857b]"
            }`}
          >
            <Sigma className="h-3 w-3" /> Formulas{formulasCount ? ` (${formulasCount})` : ""}
          </button>
        )}

        {onToggleYoutubeSummary && (
          <button
            type="button"
            onClick={() => onToggleYoutubeSummary(!includeYoutubeSummary)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition ${
              includeYoutubeSummary
                ? "border-rose-300 bg-rose-50 text-rose-900"
                : "border-[#dcd6cc] bg-white text-[#8c857b]"
            }`}
          >
            <Youtube className="h-3 w-3" /> YT Summary{hasYoutubeSummary ? " ✓" : ""}
          </button>
        )}

        {matchedItems.length > 6 && (
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter matching files..."
            className="ml-auto min-w-[130px] rounded-lg border border-[#dcd6cc] bg-white px-2 py-1 text-[10px] focus:border-[#9b1c24] focus:outline-none"
          />
        )}
      </div>

      {/* Individual Resource Checkboxes */}
      {visibleItems.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[#dcd6cc] bg-white px-3 py-2.5 text-[11px] text-[#8c857b]">
          {hiddenSeniorCount > 0
            ? `No Current Batch files linked to this topic yet. Toggle [Senior Archive]: ON above to pick from ${hiddenSeniorCount} archived slides, notes & question banks, or upload new files in Material Vault.`
            : "No matching files yet — upload slides/notes in Material Vault or click Scan All Resources."}
        </p>
      ) : (
        <div className={`grid gap-1.5 overflow-y-auto pr-1 ${compact ? "max-h-32 sm:grid-cols-2" : "max-h-40 sm:grid-cols-2 lg:grid-cols-3"}`}>
          {visibleItems.map(({ material, matchReason }) => {
            const checked = selectedSet.has(material.id);
            const isSenior = material.source_scope === "senior_archive";
            return (
              <button
                key={material.id}
                type="button"
                onClick={() => toggleOne(material.id)}
                className={`flex items-start gap-2 rounded-xl border px-2.5 py-1.5 text-left transition ${
                  checked
                    ? "border-[#9b1c24] bg-[#9b1c24]/8 text-[#14171f]"
                    : isSenior
                    ? "border-amber-200/80 bg-white hover:border-amber-400"
                    : "border-[#e5e0d8] bg-white hover:border-[#c8c0b4]"
                }`}
              >
                <span className={`mt-0.5 shrink-0 ${checked ? "text-[#9b1c24]" : "text-[#8c857b]"}`}>
                  {checked ? <CheckSquare className="h-3.5 w-3.5" /> : <Square className="h-3.5 w-3.5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-semibold text-[#14171f]">
                    {material.title}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1">
                    {isSenior ? (
                      <span className="rounded bg-amber-100 px-1 py-0.2 font-mono text-[9px] font-bold text-amber-950">
                        [Senior Archive]
                      </span>
                    ) : (
                      <span className="rounded bg-emerald-50 px-1 py-0.2 font-mono text-[9px] font-bold text-emerald-800">
                        Current
                      </span>
                    )}
                    {material.instructor_tag && (
                      <span className="rounded bg-[#14171f] px-1 py-0.2 font-mono text-[9px] font-bold text-white">
                        {material.instructor_tag}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-0.5 text-[9px] text-[#8c857b]">
                      {matchReason === "linked" ? (
                        <BookOpen className="h-2.5 w-2.5" />
                      ) : (
                        <FileText className="h-2.5 w-2.5" />
                      )}
                      {material.archive_category?.replace("_", " ") || material.kind.replace("_", " ")}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
