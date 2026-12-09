"use client";

import React, { useMemo, useState } from "react";
import {
  Archive,
  Camera,
  Check,
  Columns2,
  ExternalLink,
  FileImage,
  FileText,
  FolderSearch,
  Loader2,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { formatClientApiError } from "@/lib/gemini-errors";
import { RichMathContent } from "./RichMathContent";
import type {
  AiIngestResult,
  ArchiveCategory,
  Course,
  CourseArchiveStrategy,
  Material,
  MaterialKind,
  SourceScope,
  TopicAnalytics,
} from "@/lib/types";

interface MaterialVaultProps {
  course: Course;
  topics: TopicAnalytics[];
  materials: Material[];
  archiveStrategy?: CourseArchiveStrategy | null;
  includeSeniorArchiveInAi?: boolean;
  geminiConfigured: boolean;
  onToggleSeniorInAi?: (next: boolean) => void;
  onRefresh: () => void;
  onOpenSettings: () => void;
}

const ARCHIVE_CATEGORY_LABELS: Record<ArchiveCategory, string> = {
  slides: "Slides",
  tf_questions: "TF Questions",
  ct_questions: "CT Questions",
  offlines: "Offlines",
  onlines: "Onlines",
  quiz: "Quiz / Viva",
  practice_problems: "Practice / Lab",
  notes: "Notes",
  books: "Books",
  course_outline: "Course Outline",
  course_plan: "Course Plan",
  senior_review: "Senior Review",
  link_list: "Links / Playlists",
  other: "Other",
};

const KIND_META: Record<MaterialKind, { label: string; badge: string }> = {
  slide: { label: "Lecture Slide", badge: "bg-sky-50 text-sky-800 border-sky-200" },
  handwritten_note: {
    label: "Handwritten Note",
    badge: "bg-violet-50 text-violet-800 border-violet-200",
  },
  question_paper: {
    label: "Term Final Paper",
    badge: "bg-amber-50 text-amber-800 border-amber-200",
  },
  solution: { label: "Solution Set", badge: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  book_ref: { label: "Reference / Book", badge: "bg-slate-100 text-slate-700 border-slate-200" },
};

function formatBytes(bytes: number) {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function FilePreview({ material, label }: { material: Material | null; label: string }) {
  if (!material) {
    return (
      <div className="flex h-[420px] flex-col items-center justify-center rounded-xl border border-dashed border-[#d6d0c5] bg-[#faf9f6] p-6 text-center md:h-[540px]">
        <Columns2 className="h-7 w-7 text-[#b8b0a2]" />
        <p className="mt-2 text-xs font-semibold text-[#525866]">{label}</p>
        <p className="mt-1 text-xs text-[#8c857b]">
          Tap &ldquo;Pin Left&rdquo; or &ldquo;Pin Right&rdquo; on any slide or note below to compare side-by-side.
        </p>
      </div>
    );
  }

  const url = `/api/materials/${material.id}/file`;
  const isImage = material.mime_type.startsWith("image/");
  const isPdf = material.mime_type === "application/pdf";

  return (
    <div className="flex h-[420px] flex-col overflow-hidden rounded-xl border border-[#e5e0d8] bg-white md:h-[540px]">
      <div className="flex items-center justify-between gap-2 border-b border-[#e5e0d8] bg-[#faf9f6] px-3 py-2">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-[#14171f]">{material.title}</p>
          <p className="text-[11px] text-[#8c857b]">
            {KIND_META[material.kind]?.label}
            {material.lecture_number ? ` · ${material.lecture_number}` : ""}
            {material.version_tag ? ` · ${material.version_tag}` : ""}
          </p>
        </div>
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#dcd6cc] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#14171f] hover:bg-[#f2efe9]"
        >
          <ExternalLink className="h-3 w-3" /> Full View
        </a>
      </div>
      <div className="flex-1 overflow-auto bg-[#f2efe9]/60">
        {isPdf ? (
          <iframe src={url} title={material.title} className="h-full w-full border-0" />
        ) : isImage ? (
          <div className="flex min-h-full items-start justify-center p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={url}
              alt={material.title}
              className="max-w-full rounded-lg border border-[#e5e0d8] shadow-xs"
            />
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            <FileText className="h-8 w-8 text-[#8c857b]" />
            <p className="mt-2 text-xs text-[#525866]">Inline preview unavailable for this file type.</p>
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="mt-2 rounded-lg bg-[#14171f] px-3 py-1.5 text-xs font-semibold text-white"
            >
              Download / Open File
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

export function MaterialVault({
  course,
  topics,
  materials,
  archiveStrategy = null,
  includeSeniorArchiveInAi = false,
  geminiConfigured,
  onToggleSeniorInAi,
  onRefresh,
  onOpenSettings,
}: MaterialVaultProps) {
  const [kindFilter, setKindFilter] = useState<"all" | MaterialKind>("all");
  const [scopeFilter, setScopeFilter] = useState<"all" | SourceScope>("all");
  const [categoryFilter, setCategoryFilter] = useState<"all" | ArchiveCategory>("all");
  const [instructorFilter, setInstructorFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [splitOpen, setSplitOpen] = useState(false);
  const [leftId, setLeftId] = useState<number | null>(null);
  const [rightId, setRightId] = useState<number | null>(null);
  const [mobilePane, setMobilePane] = useState<"left" | "right">("left");

  // Senior Archive Strategy & Scan All Resources state
  const [synthesizingStrategy, setSynthesizingStrategy] = useState(false);
  const [strategyErr, setStrategyErr] = useState<string | null>(null);
  const [scanningFolder, setScanningFolder] = useState(false);
  const [scanMsg, setScanMsg] = useState<string | null>(null);
  const [scanDetails, setScanDetails] = useState<
    Array<{
      materialId: number;
      title: string;
      sourceScope: string;
      pairedSolutionTitle?: string | null;
      status: string;
      questionsAdded: number;
      solutionsPaired?: number;
      formulasAdded: number;
      matchedTopics: string[];
      error?: string;
    }>
  >([]);
  const [showStrategy, setShowStrategy] = useState(false);

  // Upload form
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<MaterialKind>("slide");
  const [topicId, setTopicId] = useState<string>("");
  const [lectureNumber, setLectureNumber] = useState("");
  const [versionTag, setVersionTag] = useState("v1");
  const [uploading, setUploading] = useState(false);
  const [uploadErr, setUploadErr] = useState<string | null>(null);

  // Gemini Auto-Ingest state
  const [ingestingId, setIngestingId] = useState<number | null>(null);
  const [ingestResult, setIngestResult] = useState<{
    materialId: number;
    data: AiIngestResult;
  } | null>(null);
  const [importingQuestions, setImportingQuestions] = useState(false);
  const [ingestBanner, setIngestBanner] = useState<string | null>(null);

  const instructors = useMemo(() => {
    const set = new Set<string>();
    for (const m of materials) {
      if (m.instructor_tag) set.add(m.instructor_tag);
    }
    return Array.from(set).sort();
  }, [materials]);

  const currentBatchCount = useMemo(
    () => materials.filter((m) => (m.source_scope || "current_batch") === "current_batch").length,
    [materials]
  );
  const seniorArchiveCount = useMemo(
    () => materials.filter((m) => m.source_scope === "senior_archive").length,
    [materials]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return materials.filter((m) => {
      const scope: SourceScope = m.source_scope === "senior_archive" ? "senior_archive" : "current_batch";
      if (scopeFilter !== "all" && scope !== scopeFilter) return false;
      if (kindFilter !== "all" && m.kind !== kindFilter) return false;
      if (categoryFilter !== "all" && m.archive_category !== categoryFilter) return false;
      if (instructorFilter !== "all" && m.instructor_tag !== instructorFilter) return false;
      if (q) {
        const hay = `${m.title} ${m.instructor_tag || ""} ${m.source_label || ""} ${m.archive_category || ""} ${m.topic_title || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [materials, kindFilter, scopeFilter, categoryFilter, instructorFilter, searchQuery]);

  async function handleScanAllResources(runAi: boolean) {
    if (runAi && !geminiConfigured) {
      onOpenSettings();
      return;
    }
    setScanningFolder(true);
    setScanMsg(null);
    setScanDetails([]);
    try {
      const res = await fetch("/api/resources/scan-all", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId: course.id,
          runAi,
          maxAiFiles: runAi ? 4 : 0,
          includeSenior: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Scan failed");
      setScanMsg(data.summary || "Scan complete.");
      setScanDetails(Array.isArray(data.details) ? data.details : []);
      onRefresh();
    } catch (err) {
      setScanMsg(formatClientApiError(err, "Resource scan failed"));
    } finally {
      setScanningFolder(false);
    }
  }

  async function handleSynthesizeStrategy() {
    if (!geminiConfigured) {
      onOpenSettings();
      return;
    }
    setSynthesizingStrategy(true);
    setStrategyErr(null);
    try {
      const res = await fetch(`/api/courses/${course.id}/strategy`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Strategy synthesis failed");
      setShowStrategy(true);
      onRefresh();
    } catch (err) {
      setStrategyErr(formatClientApiError(err, "Could not synthesize strategy"));
    } finally {
      setSynthesizingStrategy(false);
    }
  }

  const leftMat = materials.find((m) => m.id === leftId) || null;
  const rightMat = materials.find((m) => m.id === rightId) || null;

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    setUploadErr(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("course_id", String(course.id));
      fd.append("kind", kind);
      fd.append("title", title.trim() || file.name);
      if (topicId) fd.append("topic_id", topicId);
      if (lectureNumber.trim()) fd.append("lecture_number", lectureNumber.trim());
      if (versionTag.trim()) fd.append("version_tag", versionTag.trim());

      const res = await fetch("/api/materials", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");

      setFile(null);
      setTitle("");
      setLectureNumber("");
      onRefresh();
    } catch (err) {
      setUploadErr(formatClientApiError(err, "Upload failed"));
    } finally {
      setUploading(false);
    }
  }

  async function handleAutoIngest(material: Material) {
    if (!geminiConfigured) {
      onOpenSettings();
      return;
    }
    setIngestingId(material.id);
    setIngestBanner(null);
    try {
      const res = await fetch("/api/ai/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ materialId: material.id, applyUpdates: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gemini auto-ingest failed");
      setIngestResult({ materialId: material.id, data: data.result });
      onRefresh();
    } catch (err) {
      setIngestBanner(formatClientApiError(err, "Auto-ingest error"));
    } finally {
      setIngestingId(null);
    }
  }

  async function handleImportExtractedQuestions() {
    if (!ingestResult?.data.extracted_questions?.length) return;
    setImportingQuestions(true);
    try {
      const payload = {
        course_id: course.id,
        source_course_code: course.code,
        questions: ingestResult.data.extracted_questions.map((q) => ({
          course_id: course.id,
          topic_id: q.matched_topic_id,
          year: q.year || new Date().getFullYear(),
          source_course_code: q.source_course_code || course.code,
          section_set: q.section_set || "Section A",
          question_part: q.question_part || "Q1(a)",
          marks: q.marks || 10,
          statement: q.statement,
          difficulty: q.difficulty || "medium",
          status: "unsolved",
          material_id: ingestResult.materialId,
        })),
      };
      const res = await fetch("/api/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Import failed");
      setIngestBanner(`Imported ${data.count} extracted questions into the Question Bank!`);
      setIngestResult(null);
      onRefresh();
    } catch (err) {
      setIngestBanner(formatClientApiError(err, "Failed to import questions"));
    } finally {
      setImportingQuestions(false);
    }
  }

  async function handleDelete(id: number) {
    await fetch(`/api/materials/${id}`, { method: "DELETE" });
    if (leftId === id) setLeftId(null);
    if (rightId === id) setRightId(null);
    onRefresh();
  }

  async function handleUpdateTopic(materialId: number, newTopicId: string) {
    await fetch(`/api/materials/${materialId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic_id: newTopicId ? Number(newTopicId) : null }),
    });
    onRefresh();
  }

  return (
    <div className="space-y-6">
      {/* Upload Card */}
      <form
        onSubmit={handleUpload}
        className="rounded-2xl border border-[#e5e0d8] bg-white p-5 shadow-xs"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#14171f]">
              Upload Lecture Slides, Handwritten Notes, or Past Term Final Papers
            </h3>
            <p className="text-xs text-[#525866]">
              Supports PDF, PNG, JPG, WEBP · Stored locally in <code className="font-mono text-[11px]">data/uploads/{course.code.replace(/\s+/g, "_")}</code>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSplitOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              splitOpen
                ? "border-[#9b1c24] bg-[#9b1c24] text-white"
                : "border-[#dcd6cc] bg-[#faf9f6] text-[#14171f] hover:bg-[#f2efe9]"
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
            {splitOpen ? "Hide Side-by-Side Viewer" : "Open Side-by-Side Viewer"}
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="flex gap-2 lg:col-span-2">
            <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#c8c0b4] bg-[#faf9f6] px-3 py-2.5 text-xs font-semibold text-[#14171f] hover:border-[#9b1c24] hover:bg-[#9b1c24]/5">
              <Upload className="h-4 w-4 shrink-0 text-[#9b1c24]" />
              <span className="truncate">
                {file ? `${file.name} (${formatBytes(file.size)})` : "Choose PDF / Image..."}
              </span>
              <input
                type="file"
                accept=".pdf,image/*,.txt,.md"
                className="hidden"
                onChange={(e) => {
                  const picked = e.target.files?.[0] || null;
                  setFile(picked);
                  if (picked && !title) {
                    setTitle(picked.name.replace(/\.[^/.]+$/, ""));
                  }
                }}
              />
            </label>

            <label
              title="Snap a photo of handwritten notes on iPad or mobile"
              className="flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#9b1c24]/30 bg-[#9b1c24]/5 px-3 py-2.5 text-xs font-semibold text-[#9b1c24] hover:bg-[#9b1c24]/10"
            >
              <Camera className="h-4 w-4" />
              <span>Snap Note</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const picked = e.target.files?.[0] || null;
                  if (picked) {
                    setFile(picked);
                    setKind("handwritten_note");
                    if (!title) {
                      setTitle(
                        `${course.code} Handwritten Note (${new Date().toLocaleDateString()})`
                      );
                    }
                  }
                }}
              />
            </label>
          </div>

          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as MaterialKind)}
            className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs font-medium focus:border-[#9b1c24] focus:bg-white focus:outline-none"
          >
            <option value="slide">Lecture Slide</option>
            <option value="handwritten_note">Handwritten Note</option>
            <option value="question_paper">Past Term Final Paper</option>
            <option value="solution">Solution Set</option>
            <option value="book_ref">Book / Reference</option>
          </select>

          <select
            value={topicId}
            onChange={(e) => setTopicId(e.target.value)}
            className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs font-medium focus:border-[#9b1c24] focus:bg-white focus:outline-none"
          >
            <option value="">Auto-tag or link topic later</option>
            {topics.map((t) => (
              <option key={t.id} value={t.id}>
                [{t.module_group}] {t.title}
              </option>
            ))}
          </select>

          <button
            type="submit"
            disabled={!file || uploading}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#9b1c24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#78131a] disabled:opacity-45"
          >
            {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            {uploading ? "Uploading..." : "Add to Vault"}
          </button>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <input
            type="text"
            placeholder="Material title (e.g. Lec 07 - Dynamic Programming)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-1.5 text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
          />
          <input
            type="text"
            placeholder="Lecture / Week tag (e.g. Lec 07, TF 2023)"
            value={lectureNumber}
            onChange={(e) => setLectureNumber(e.target.value)}
            className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-1.5 text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
          />
          <input
            type="text"
            placeholder="Version tag (e.g. v1, revised-midterm)"
            value={versionTag}
            onChange={(e) => setVersionTag(e.target.value)}
            className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-1.5 text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
          />
        </div>

        {uploadErr && <p className="mt-2 text-xs font-medium text-rose-700">{uploadErr}</p>}
      </form>

      {/* Side-by-Side Split Viewer */}
      {splitOpen && (
        <div className="rounded-2xl border border-[#e5e0d8] bg-white p-4 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Columns2 className="h-4 w-4 text-[#9b1c24]" />
              <h3 className="text-sm font-bold text-[#14171f]">
                Side-by-Side Study Viewer (Slide ↔ Handwritten Note)
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={leftId ?? ""}
                onChange={(e) => setLeftId(e.target.value ? Number(e.target.value) : null)}
                className="rounded-lg border border-[#dcd6cc] bg-[#faf9f6] px-2.5 py-1 text-xs"
              >
                <option value="">Left Pane: Select file...</option>
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    [{KIND_META[m.kind]?.label}] {m.title}
                  </option>
                ))}
              </select>
              <select
                value={rightId ?? ""}
                onChange={(e) => setRightId(e.target.value ? Number(e.target.value) : null)}
                className="rounded-lg border border-[#dcd6cc] bg-[#faf9f6] px-2.5 py-1 text-xs"
              >
                <option value="">Right Pane: Select file...</option>
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    [{KIND_META[m.kind]?.label}] {m.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Phone toggle between Left / Right pane; iPad (md+) & Desktop show true side-by-side */}
          <div className="mb-3 flex items-center gap-1 rounded-xl border border-[#e5e0d8] bg-[#faf9f6] p-1 md:hidden">
            <button
              type="button"
              onClick={() => setMobilePane("left")}
              className={`flex-1 rounded-lg py-1.5 text-xs font-semibold ${
                mobilePane === "left" ? "bg-[#14171f] text-white" : "text-[#525866]"
              }`}
            >
              Left Pane (Slide)
            </button>
            <button
              type="button"
              onClick={() => setMobilePane("right")}
              className={`flex-1 rounded-lg py-1.5 text-xs font-semibold ${
                mobilePane === "right" ? "bg-[#14171f] text-white" : "text-[#525866]"
              }`}
            >
              Right Pane (Note)
            </button>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className={mobilePane === "left" ? "block" : "hidden md:block"}>
              <FilePreview material={leftMat} label="Left Pane (e.g. Teacher Lecture Slide)" />
            </div>
            <div className={mobilePane === "right" ? "block" : "hidden md:block"}>
              <FilePreview material={rightMat} label="Right Pane (e.g. Your Handwritten Notes)" />
            </div>
          </div>
        </div>
      )}

      {/* Gemini Auto-Ingest Result Drawer */}
      {ingestBanner && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
          <span>{ingestBanner}</span>
          <button onClick={() => setIngestBanner(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {ingestResult && (
        <div className="rounded-2xl border border-[#9b1c24]/30 bg-white p-5 shadow-md space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#9b1c24]" />
              <h4 className="text-sm font-bold text-[#14171f]">
                Gemini Auto-Ingest & Topic Tagging Result
              </h4>
            </div>
            <button
              onClick={() => setIngestResult(null)}
              className="rounded-lg p-1 text-[#8c857b] hover:bg-[#f2efe9]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="text-xs leading-relaxed text-[#14171f]">{ingestResult.data.summary}</p>

          <div className="flex flex-wrap gap-1.5">
            {ingestResult.data.matched_topic_names.map((t, i) => (
              <span
                key={i}
                className="inline-flex items-center gap-1 rounded-full bg-[#9b1c24]/10 px-2.5 py-0.5 text-xs font-semibold text-[#9b1c24]"
              >
                <Tag className="h-3 w-3" /> {t}
              </span>
            ))}
            {ingestResult.data.key_concepts.map((c, i) => (
              <span
                key={i}
                className="rounded-full bg-[#f2efe9] px-2.5 py-0.5 text-xs text-[#525866]"
              >
                {c}
              </span>
            ))}
          </div>

          {ingestResult.data.extracted_questions &&
            ingestResult.data.extracted_questions.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-amber-950">
                    Extracted {ingestResult.data.extracted_questions.length} Past Term Final Questions
                  </p>
                  <button
                    onClick={handleImportExtractedQuestions}
                    disabled={importingQuestions}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#9b1c24] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#78131a] disabled:opacity-50"
                  >
                    {importingQuestions ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    Import All into Question Bank
                  </button>
                </div>

                <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                  {ingestResult.data.extracted_questions.map((q, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-amber-200/80 bg-white p-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2 font-mono text-[11px] font-semibold text-amber-900">
                        <span>{q.section_set}</span>
                        <span>{q.question_part}</span>
                        <span>· {q.marks} marks</span>
                        <span className="uppercase">{q.difficulty}</span>
                      </div>
                      <p className="mt-1 text-[#14171f]">{q.statement}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
        </div>
      )}

      {/* Senior Archive Isolation, Strategy Playbook & Local Scanner Strip */}
      <div className="rounded-2xl border border-amber-200/80 bg-amber-50/40 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-lg bg-amber-900 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
              <Archive className="h-3 w-3" /> Senior Archive Isolation
            </span>
            <span className="text-xs font-semibold text-[#14171f]">
              {currentBatchCount} Current Batch · {seniorArchiveCount} [Senior Archive]
            </span>
            {instructors.length > 0 && (
              <span className="text-[11px] text-[#525866]">
                · Instructors: {instructors.join(", ")}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onToggleSeniorInAi && (
              <button
                type="button"
                onClick={() => onToggleSeniorInAi(!includeSeniorArchiveInAi)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-semibold transition ${
                  includeSeniorArchiveInAi
                    ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                    : "border-[#dcd6cc] bg-white text-[#525866]"
                }`}
                title="Control whether [Senior Archive] files are automatically included in AI tutor/study prompts"
              >
                <span>AI Context: {includeSeniorArchiveInAi ? "Includes Archive" : "Current Batch Only"}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleScanAllResources(true)}
              disabled={scanningFolder}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24] px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs hover:bg-[#78131a] disabled:opacity-50"
              title="Scan local folders & analyze unindexed slides/papers with Gemini 4 Hydrogen, auto-propagating questions, formulas & topic links across the app"
            >
              {scanningFolder ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {scanningFolder ? "Scanning & Propagating..." : "Scan All Resources (Gemini 4)"}
            </button>

            <button
              type="button"
              onClick={() => handleScanAllResources(false)}
              disabled={scanningFolder}
              className="inline-flex items-center gap-1 rounded-xl border border-[#dcd6cc] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#14171f] hover:bg-[#f2efe9] disabled:opacity-50"
              title="Fast local-only folder sync without AI calls"
            >
              <FolderSearch className="h-3 w-3 text-[#9b1c24]" />
              Quick Folder Sync
            </button>

            {seniorArchiveCount > 0 && (
              <button
                type="button"
                onClick={() => setShowStrategy((v) => !v)}
                className="inline-flex items-center gap-1 rounded-xl bg-[#14171f] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-black"
              >
                {showStrategy ? "Hide Strategy Playbook" : "Teacher-Style Strategy"}
              </button>
            )}
          </div>
        </div>

        {scanMsg && (
          <div className="rounded-xl bg-white px-3 py-2.5 text-xs text-[#14171f] border border-amber-200 space-y-2">
            <p className="font-semibold">{scanMsg}</p>
            {(() => {
              const hdErrors = scanDetails.filter(
                (d) => d.status === "error" && /high demand|rate limit|unavailable/i.test(d.error || "")
              );
              const regularDetails = scanDetails.filter(
                (d) => !(d.status === "error" && /high demand|rate limit|unavailable/i.test(d.error || ""))
              );
              return (
                <>
                  {hdErrors.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
                      <span>
                        Gemini is experiencing high demand right now ({hdErrors.length} file
                        {hdErrors.length === 1 ? "" : "s"} paused cleanly; completed files were saved).
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={scanningFolder}
                          onClick={() => handleScanAllResources(true)}
                          className="rounded-md bg-[#9b1c24] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-[#78131a]"
                        >
                          Retry
                        </button>
                        <button
                          type="button"
                          onClick={onOpenSettings}
                          className="rounded-md border border-amber-400 bg-white px-2 py-0.5 text-[10px] font-semibold text-amber-950 hover:bg-amber-100"
                        >
                          Switch Model
                        </button>
                      </div>
                    </div>
                  )}
                  {regularDetails.length > 0 && (
                    <div className="space-y-1 border-t border-[#efeae2] pt-2">
                      {regularDetails.map((d) => (
                        <div
                          key={d.materialId}
                          className="flex flex-wrap items-center justify-between gap-2 text-[11px]"
                        >
                          <span className="truncate font-medium text-[#14171f]">
                            {d.sourceScope === "senior_archive" ? "[Archive] " : ""}
                            {d.title}
                            {d.pairedSolutionTitle ? ` ↔ ${d.pairedSolutionTitle}` : ""}
                          </span>
                          <span
                            className={`font-mono text-[10px] ${
                              d.status === "analyzed" ? "text-emerald-700" : "text-rose-700"
                            }`}
                          >
                            {d.status === "analyzed"
                              ? `+${d.questionsAdded} Qs${
                                  d.solutionsPaired ? ` · ${d.solutionsPaired} sols` : ""
                                } · +${d.formulasAdded} formulas${
                                  d.matchedTopics.length > 0
                                    ? ` · ${d.matchedTopics.slice(0, 2).join(", ")}`
                                    : ""
                                }`
                              : d.error || "Skipped"}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        )}

        {showStrategy && (
          <div className="rounded-xl border border-[#e5e0d8] bg-white p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#efeae2] pb-2.5">
              <div>
                <h4 className="font-bold text-[#14171f]">
                  {course.code} — [Senior Archive] Strategy & Teacher-Style Summary
                </h4>
                <p className="text-[11px] text-[#525866]">
                  Reference guidance extracted from Senior Reviews, Course Outlines, and instructor slide sets.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSynthesizeStrategy}
                disabled={synthesizingStrategy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#78131a] disabled:opacity-50"
              >
                {synthesizingStrategy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {synthesizingStrategy
                  ? "Reading Senior Reviews..."
                  : "Synthesize with Gemini 4 Hydrogen"}
              </button>
            </div>

            {strategyErr && (
              <p className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs text-rose-800">{strategyErr}</p>
            )}

            {archiveStrategy ? (
              <div className="space-y-3">
                {archiveStrategy.instructor_notes.length > 0 && (
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {archiveStrategy.instructor_notes.map((inst, i) => (
                      <div
                        key={i}
                        className="rounded-xl border border-[#efeae2] bg-[#faf9f6] p-2.5"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="rounded bg-[#14171f] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                            {inst.instructor}
                          </span>
                          <span className="font-mono text-[10px] text-[#8c857b]">
                            {inst.slide_count} files
                          </span>
                        </div>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-[#525866]">
                          {inst.summary}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="rounded-xl border border-[#efeae2] bg-[#faf9f6] p-3 text-xs text-[#14171f]">
                  <RichMathContent text={archiveStrategy.strategy_md} />
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#525866]">
                Click <strong>Synthesize with Gemini 4 Hydrogen</strong> to summarize senior course reviews and teacher styles.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Filter Bar (Source Scope + Kind + Category + Instructor + Search) */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: `All Sources (${materials.length})` },
              { id: "current_batch", label: `Current Batch (${currentBatchCount})` },
              { id: "senior_archive", label: `[Senior Archive] (${seniorArchiveCount})` },
            ] as const
          ).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setScopeFilter(s.id)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                scopeFilter === s.id
                  ? s.id === "senior_archive"
                    ? "border-amber-700 bg-amber-800 text-white"
                    : "border-[#9b1c24] bg-[#9b1c24] text-white"
                  : "border-[#e5e0d8] bg-white text-[#525866] hover:bg-[#f2efe9]"
              }`}
            >
              {s.label}
            </button>
          ))}

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as "all" | ArchiveCategory)}
            className="rounded-xl border border-[#dcd6cc] bg-white px-2.5 py-1.5 text-xs font-medium text-[#14171f]"
          >
            <option value="all">All Categories</option>
            {Object.entries(ARCHIVE_CATEGORY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>

          {instructors.length > 0 && (
            <select
              value={instructorFilter}
              onChange={(e) => setInstructorFilter(e.target.value)}
              className="rounded-xl border border-[#dcd6cc] bg-white px-2.5 py-1.5 text-xs font-medium text-[#14171f]"
            >
              <option value="all">All Instructors</option>
              {instructors.map((inst) => (
                <option key={inst} value={inst}>
                  {inst}
                </option>
              ))}
            </select>
          )}

          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter files by title or tag..."
            className="min-w-[160px] flex-1 rounded-xl border border-[#dcd6cc] bg-white px-3 py-1.5 text-xs focus:border-[#9b1c24] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(["all", "slide", "handwritten_note", "question_paper", "solution", "book_ref"] as const).map(
            (k) => (
              <button
                key={k}
                onClick={() => setKindFilter(k)}
                className={`rounded-xl border px-2.5 py-1 text-[11px] font-semibold transition ${
                  kindFilter === k
                    ? "border-[#14171f] bg-[#14171f] text-white"
                    : "border-[#e5e0d8] bg-white text-[#525866] hover:bg-[#f2efe9]"
                }`}
              >
                {k === "all" ? `All Types` : KIND_META[k].label}
              </button>
            )
          )}
        </div>
      </div>

      {/* Material Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#dcd6cc] bg-white p-12 text-center">
          <FileText className="mx-auto h-8 w-8 text-[#b8b0a2]" />
          <p className="mt-2 text-sm font-semibold text-[#14171f]">
            No files in this course vault yet
          </p>
          <p className="mt-1 text-xs text-[#525866]">
            Upload lecture slides, scanned/iPad handwritten notes, or past Term Final PDFs above—then use Side-by-Side Viewer or Gemini Auto-Ingest.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filtered.map((mat) => {
            const isImg = mat.mime_type.startsWith("image/");
            const isIngesting = ingestingId === mat.id;
            return (
              <div
                key={mat.id}
                className="flex flex-col justify-between rounded-2xl border border-[#e5e0d8] bg-white p-4 shadow-xs transition hover:border-[#cfc8bc]"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#f2efe9] text-[#525866]">
                        {isImg ? (
                          <FileImage className="h-4 w-4" />
                        ) : (
                          <FileText className="h-4 w-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <h4 className="truncate text-sm font-semibold text-[#14171f]">
                          {mat.title}
                        </h4>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {mat.source_scope === "senior_archive" ? (
                            <span className="rounded-md border border-amber-300 bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-950">
                              [Senior Archive]
                            </span>
                          ) : (
                            <span className="rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                              Current Batch
                            </span>
                          )}
                          {mat.instructor_tag && (
                            <span className="rounded-md bg-[#14171f] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                              {mat.instructor_tag}
                            </span>
                          )}
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                              KIND_META[mat.kind]?.badge
                            }`}
                          >
                            {mat.archive_category && ARCHIVE_CATEGORY_LABELS[mat.archive_category]
                              ? ARCHIVE_CATEGORY_LABELS[mat.archive_category]
                              : KIND_META[mat.kind]?.label}
                          </span>
                          {mat.lecture_number && (
                            <span className="rounded-md bg-[#f2efe9] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#525866]">
                              {mat.lecture_number}
                            </span>
                          )}
                          {mat.version_tag && mat.version_tag !== "senior-archive" && (
                            <span className="rounded-md bg-amber-50 px-2 py-0.5 font-mono text-[10px] text-amber-800">
                              {mat.version_tag}
                            </span>
                          )}
                          <span className="text-[11px] text-[#8c857b]">
                            {formatBytes(mat.file_size)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => handleDelete(mat.id)}
                      className="rounded-lg p-1 text-[#8c857b] hover:bg-rose-50 hover:text-rose-700"
                      title="Delete file"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {mat.ai_summary && (
                    <p className="mt-2.5 rounded-xl bg-[#faf9f6] p-2.5 text-xs leading-relaxed text-[#525866]">
                      {mat.ai_summary}
                    </p>
                  )}

                  <div className="mt-3">
                    <select
                      value={mat.topic_id ?? ""}
                      onChange={(e) => handleUpdateTopic(mat.id, e.target.value)}
                      className="w-full rounded-lg border border-[#e5e0d8] bg-[#faf9f6] px-2.5 py-1.5 text-xs text-[#525866] focus:border-[#9b1c24] focus:outline-none"
                    >
                      <option value="">Linked Topic: Unassigned</option>
                      {topics.map((t) => (
                        <option key={t.id} value={t.id}>
                          Topic: {t.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#efeae2] pt-3">
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => {
                        setLeftId(mat.id);
                        setSplitOpen(true);
                      }}
                      className="rounded-lg border border-[#dcd6cc] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#14171f] hover:bg-[#f2efe9]"
                    >
                      Pin Left
                    </button>
                    <button
                      onClick={() => {
                        setRightId(mat.id);
                        setSplitOpen(true);
                      }}
                      className="rounded-lg border border-[#dcd6cc] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#14171f] hover:bg-[#f2efe9]"
                    >
                      Pin Right
                    </button>
                    <a
                      href={`/api/materials/${mat.id}/file`}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg px-2 py-1 text-[11px] font-medium text-[#525866] hover:bg-[#f2efe9]"
                    >
                      Open
                    </a>
                  </div>

                  <button
                    onClick={() => handleAutoIngest(mat)}
                    disabled={isIngesting}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#9b1c24]/10 px-2.5 py-1 text-[11px] font-semibold text-[#9b1c24] hover:bg-[#9b1c24]/20 disabled:opacity-50"
                  >
                    {isIngesting ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Sparkles className="h-3 w-3" />
                    )}
                    {isIngesting
                      ? "Analyzing..."
                      : mat.kind === "question_paper"
                      ? "AI Extract Questions"
                      : "AI Auto-Tag"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
