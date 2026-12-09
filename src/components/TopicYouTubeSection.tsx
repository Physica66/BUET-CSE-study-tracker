"use client";

import React, { useMemo, useState } from "react";
import {
  Check,
  CheckSquare,
  ExternalLink,
  FileText,
  ListVideo,
  Loader2,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  Sparkles,
  Square,
  Trash2,
  X,
  Youtube,
} from "lucide-react";
import { formatClientApiError } from "@/lib/gemini-errors";
import type {
  AiYoutubeSuggestion,
  AiYoutubeSuggestionsResult,
  PlaylistPreviewResult,
  TopicAnalytics,
  TopicYoutubeClass,
} from "@/lib/types";

interface TopicYouTubeSectionProps {
  topic: TopicAnalytics;
  classes: TopicYoutubeClass[];
  geminiConfigured: boolean;
  onRefresh: () => void;
  onOpenSettings: () => void;
}

function detectPlaylistLink(url: string): { hasPlaylist: boolean; hasVideo: boolean } {
  const trimmed = url.trim();
  if (!trimmed) return { hasPlaylist: false, hasVideo: false };
  const listMatch = trimmed.match(/[?&]list=([A-Za-z0-9_-]+)/);
  const playlistId = listMatch?.[1] || null;
  const hasPlaylist = Boolean(
    playlistId && (!playlistId.startsWith("RD") || trimmed.includes("/playlist"))
  );
  const hasVideo = Boolean(
    trimmed.match(/(?:[?&]v=|youtu\.be\/|shorts\/|embed\/|live\/)([A-Za-z0-9_-]{11})/)
  );
  return { hasPlaylist, hasVideo };
}

export function TopicYouTubeSection({
  topic,
  classes,
  geminiConfigured,
  onRefresh,
  onOpenSettings,
}: TopicYouTubeSectionProps) {
  // URL / manual add state
  const [urlInput, setUrlInput] = useState("");
  const [titleInput, setTitleInput] = useState("");
  const [notesInput, setNotesInput] = useState("");
  const [addingSingle, setAddingSingle] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);

  // Playlist preview & bulk import state
  const [previewingPlaylist, setPreviewingPlaylist] = useState(false);
  const [playlistPreview, setPlaylistPreview] = useState<PlaylistPreviewResult | null>(null);
  const [selectedVideoIds, setSelectedVideoIds] = useState<Set<string>>(new Set());
  const [importingBulk, setImportingBulk] = useState(false);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  // Per-class inline student notes editing
  const [editingNoteClassId, setEditingNoteClassId] = useState<number | null>(null);
  const [classNoteDraft, setClassNoteDraft] = useState("");

  // Gemini 4 Hydrogen suggestions state
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [suggestionsData, setSuggestionsData] = useState<AiYoutubeSuggestionsResult | null>(null);
  const [suggestionsError, setSuggestionsError] = useState<string | null>(null);
  const [savingSuggestionIdx, setSavingSuggestionIdx] = useState<number | null>(null);

  // Gemini 4 Hydrogen summary notes state
  const [generatingSummary, setGeneratingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [editingSummary, setEditingSummary] = useState(false);
  const [summaryDraft, setSummaryDraft] = useState(topic.youtube_summary_notes || "");
  const [savingSummary, setSavingSummary] = useState(false);

  const linkFlags = useMemo(() => detectPlaylistLink(urlInput), [urlInput]);
  const completedCount = classes.filter((c) => c.completed === 1).length;

  // Group classes by playlist_id while keeping standalone classes clean
  const { playlistGroups, standaloneClasses } = useMemo(() => {
    const groups = new Map<
      string,
      { playlistId: string; playlistTitle: string; items: TopicYoutubeClass[] }
    >();
    const standalone: TopicYoutubeClass[] = [];

    for (const cls of classes) {
      if (cls.playlist_id) {
        if (!groups.has(cls.playlist_id)) {
          groups.set(cls.playlist_id, {
            playlistId: cls.playlist_id,
            playlistTitle: cls.playlist_title || `Playlist (${cls.playlist_id})`,
            items: [],
          });
        }
        groups.get(cls.playlist_id)!.items.push(cls);
      } else {
        standalone.push(cls);
      }
    }

    return {
      playlistGroups: Array.from(groups.values()),
      standaloneClasses: standalone,
    };
  }, [classes]);

  async function handleAddSingleVideo(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!urlInput.trim()) return;
    setAddingSingle(true);
    setUrlError(null);
    setImportFeedback(null);
    try {
      const res = await fetch(`/api/topics/${topic.id}/youtube-classes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          youtube_url: urlInput.trim(),
          title: titleInput.trim() || undefined,
          student_notes: notesInput.trim(),
          source_type: "manual",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add class");
      setUrlInput("");
      setTitleInput("");
      setNotesInput("");
      onRefresh();
    } catch (err) {
      setUrlError(formatClientApiError(err, "Failed to add YouTube class"));
    } finally {
      setAddingSingle(false);
    }
  }

  async function handlePreviewPlaylist() {
    if (!urlInput.trim()) return;
    setPreviewingPlaylist(true);
    setUrlError(null);
    setImportFeedback(null);
    try {
      const res = await fetch(`/api/topics/${topic.id}/youtube-classes/preview-playlist`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: urlInput.trim() }),
      });
      const data: PlaylistPreviewResult & { error?: string } = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to preview playlist");
      setPlaylistPreview(data);
      setSelectedVideoIds(new Set(data.items.map((item) => item.video_id)));
    } catch (err) {
      setUrlError(formatClientApiError(err, "Could not preview playlist"));
    } finally {
      setPreviewingPlaylist(false);
    }
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!urlInput.trim()) return;
    if (linkFlags.hasPlaylist) {
      await handlePreviewPlaylist();
    } else {
      await handleAddSingleVideo();
    }
  }

  function togglePreviewSelection(videoId: string) {
    setSelectedVideoIds((prev) => {
      const next = new Set(prev);
      if (next.has(videoId)) next.delete(videoId);
      else next.add(videoId);
      return next;
    });
  }

  async function handleBulkImport() {
    if (!playlistPreview) return;
    const chosen = playlistPreview.items.filter((i) => selectedVideoIds.has(i.video_id));
    if (chosen.length === 0) return;

    setImportingBulk(true);
    setUrlError(null);
    try {
      const res = await fetch(`/api/topics/${topic.id}/youtube-classes/bulk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playlist_id: playlistPreview.playlist_id,
          playlist_title: playlistPreview.playlist_title,
          items: chosen,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Bulk import failed");
      setImportFeedback(
        `Imported ${data.insertedCount} classes from "${
          playlistPreview.playlist_title || "playlist"
        }"${data.skippedCount ? ` (${data.skippedCount} already saved)` : ""}.`
      );
      setPlaylistPreview(null);
      setUrlInput("");
      setTitleInput("");
      setNotesInput("");
      onRefresh();
    } catch (err) {
      setUrlError(formatClientApiError(err, "Failed to import playlist"));
    } finally {
      setImportingBulk(false);
    }
  }

  async function toggleCompleted(cls: TopicYoutubeClass) {
    await fetch(`/api/topics/${topic.id}/youtube-classes/${cls.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ completed: cls.completed ? 0 : 1 }),
    });
    onRefresh();
  }

  async function saveClassNote(classId: number) {
    await fetch(`/api/topics/${topic.id}/youtube-classes/${classId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ student_notes: classNoteDraft }),
    });
    setEditingNoteClassId(null);
    onRefresh();
  }

  async function deleteClass(classId: number) {
    await fetch(`/api/topics/${topic.id}/youtube-classes/${classId}`, {
      method: "DELETE",
    });
    onRefresh();
  }

  async function handleFetchSuggestions() {
    if (!geminiConfigured) {
      onOpenSettings();
      return;
    }
    setLoadingSuggestions(true);
    setSuggestionsError(null);
    try {
      const res = await fetch(`/api/topics/${topic.id}/youtube-suggestions`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to fetch suggestions");
      setSuggestionsData(data.result);
    } catch (err) {
      setSuggestionsError(formatClientApiError(err, "Suggestion request failed"));
    } finally {
      setLoadingSuggestions(false);
    }
  }

  async function handleSaveSuggestion(s: AiYoutubeSuggestion, idx: number) {
    setSavingSuggestionIdx(idx);
    try {
      await fetch(`/api/topics/${topic.id}/youtube-classes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: s.title,
          youtube_url: s.youtube_url,
          channel_name: s.channel_name,
          source_type: "suggested",
          student_notes: `${s.estimated_duration} · ${s.why_it_fits}`,
        }),
      });
      onRefresh();
    } finally {
      setSavingSuggestionIdx(null);
    }
  }

  async function handleGenerateSummary() {
    if (!geminiConfigured) {
      onOpenSettings();
      return;
    }
    setGeneratingSummary(true);
    setSummaryError(null);
    try {
      const res = await fetch(`/api/topics/${topic.id}/youtube-summary`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate summary notes");
      setSummaryDraft(data.youtube_summary_notes || "");
      setEditingSummary(false);
      onRefresh();
    } catch (err) {
      setSummaryError(formatClientApiError(err, "Summary generation failed"));
    } finally {
      setGeneratingSummary(false);
    }
  }

  async function handleSaveSummaryManual() {
    setSavingSummary(true);
    try {
      await fetch(`/api/topics/${topic.id}/youtube-summary`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ youtube_summary_notes: summaryDraft }),
      });
      setEditingSummary(false);
      onRefresh();
    } finally {
      setSavingSummary(false);
    }
  }

  function renderClassRow(cls: TopicYoutubeClass) {
    const isDone = cls.completed === 1;
    const isEditingNote = editingNoteClassId === cls.id;

    return (
      <div
        key={cls.id}
        className={`rounded-xl border px-3 py-2.5 transition ${
          isDone
            ? "border-emerald-200/80 bg-emerald-50/40"
            : "border-[#e5e0d8] bg-white"
        }`}
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => toggleCompleted(cls)}
              title={isDone ? "Mark incomplete" : "Mark class completed"}
              className={`mt-0.5 shrink-0 transition ${
                isDone ? "text-emerald-600" : "text-[#8c857b] hover:text-[#14171f]"
              }`}
            >
              {isDone ? (
                <CheckSquare className="h-4.5 w-4.5" />
              ) : (
                <Square className="h-4.5 w-4.5" />
              )}
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {cls.position_index !== null && (
                  <span className="rounded bg-[#14171f] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                    #{cls.position_index}
                  </span>
                )}
                <a
                  href={cls.youtube_url}
                  target="_blank"
                  rel="noreferrer"
                  className={`inline-flex items-center gap-1 text-xs font-semibold hover:underline ${
                    isDone ? "text-emerald-900 line-through decoration-emerald-500/60" : "text-[#14171f]"
                  }`}
                >
                  <span className="break-words">{cls.title}</span>
                  <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
                </a>
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#525866]">
                {cls.channel_name && <span className="font-medium">{cls.channel_name}</span>}
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                    cls.source_type === "suggested"
                      ? "bg-violet-50 text-violet-800"
                      : cls.source_type === "playlist"
                      ? "bg-rose-50 text-rose-800"
                      : "bg-[#f2efe9] text-[#525866]"
                  }`}
                >
                  {cls.source_type === "suggested"
                    ? "Gemini Suggested"
                    : cls.source_type === "playlist"
                    ? "Playlist"
                    : "Manual"}
                </span>
              </div>

              {cls.student_notes && !isEditingNote && (
                <p className="mt-1.5 rounded-lg bg-[#faf9f6] px-2.5 py-1.5 text-[11px] text-[#525866]">
                  {cls.student_notes}
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                if (isEditingNote) {
                  setEditingNoteClassId(null);
                } else {
                  setEditingNoteClassId(cls.id);
                  setClassNoteDraft(cls.student_notes || "");
                }
              }}
              title="Add/edit timestamps or notes for this class"
              className="rounded-lg p-1.5 text-[#8c857b] hover:bg-[#f2efe9] hover:text-[#14171f]"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => deleteClass(cls.id)}
              title="Remove class"
              className="rounded-lg p-1.5 text-[#8c857b] hover:bg-rose-50 hover:text-rose-700"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {isEditingNote && (
          <div className="mt-2.5 flex flex-col gap-2 border-t border-[#efeae2] pt-2.5 sm:flex-row">
            <input
              type="text"
              value={classNoteDraft}
              onChange={(e) => setClassNoteDraft(e.target.value)}
              placeholder="Timestamps, key proof insights, or doubts from this video..."
              className="flex-1 rounded-lg border border-[#dcd6cc] bg-[#faf9f6] px-2.5 py-1.5 text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
            />
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setEditingNoteClassId(null)}
                className="rounded-lg border border-[#dcd6cc] px-2.5 py-1 text-[11px] font-semibold text-[#525866]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => saveClassNote(cls.id)}
                className="rounded-lg bg-[#14171f] px-3 py-1 text-[11px] font-semibold text-white"
              >
                Save Note
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mt-5 space-y-4 border-t border-[#e5e0d8] pt-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Youtube className="h-4 w-4 text-rose-600" />
          <h4 className="text-xs font-bold uppercase tracking-wide text-[#14171f]">
            YouTube Classes & Playlists
          </h4>
          {classes.length > 0 && (
            <span className="rounded-full bg-[#f2efe9] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#525866]">
              {completedCount}/{classes.length} completed
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleFetchSuggestions}
            disabled={loadingSuggestions}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#9b1c24]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#9b1c24] hover:bg-[#9b1c24]/5 disabled:opacity-50"
          >
            {loadingSuggestions ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {loadingSuggestions ? "Finding Classes..." : "Suggest Classes (Gemini 4 Hydrogen)"}
          </button>

          <button
            type="button"
            onClick={handleGenerateSummary}
            disabled={completedCount === 0 || generatingSummary}
            title={
              completedCount === 0
                ? "Complete at least 1 class to synthesize summary notes"
                : "Synthesize revision notes from completed classes + topic slides"
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#78131a] disabled:opacity-45"
          >
            {generatingSummary ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileText className="h-3.5 w-3.5" />
            )}
            {generatingSummary
              ? "Synthesizing..."
              : `Generate Summary Notes${completedCount > 0 ? ` (${completedCount})` : ""}`}
          </button>
        </div>
      </div>

      {/* Paste Single Video OR Playlist Form */}
      <form
        onSubmit={handleFormSubmit}
        className="rounded-xl border border-[#e5e0d8] bg-white p-3.5 space-y-2.5"
      >
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <input
              type="url"
              required
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                setUrlError(null);
              }}
              placeholder="Paste a YouTube video link (watch?v= / youtu.be) or full playlist URL (list=...)..."
              className="w-full rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs text-[#14171f] focus:border-[#9b1c24] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex shrink-0 gap-1.5">
            {linkFlags.hasPlaylist ? (
              <>
                <button
                  type="submit"
                  disabled={previewingPlaylist}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#78131a] disabled:opacity-50"
                >
                  {previewingPlaylist ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ListVideo className="h-3.5 w-3.5" />
                  )}
                  {previewingPlaylist ? "Loading Playlist..." : "Import Playlist"}
                </button>
                {linkFlags.hasVideo && (
                  <button
                    type="button"
                    onClick={() => handleAddSingleVideo()}
                    disabled={addingSingle}
                    className="rounded-xl border border-[#dcd6cc] bg-white px-3 py-2 text-xs font-semibold text-[#525866] hover:bg-[#f2efe9]"
                  >
                    Single Video Only
                  </button>
                )}
              </>
            ) : (
              <button
                type="submit"
                disabled={addingSingle || !urlInput.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#14171f] px-3.5 py-2 text-xs font-semibold text-white hover:bg-black disabled:opacity-45"
              >
                {addingSingle ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                {addingSingle ? "Adding..." : "Add Class"}
              </button>
            )}
          </div>
        </div>

        {/* Optional single-video metadata row (hidden when playlist detected) */}
        {!linkFlags.hasPlaylist && (
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              placeholder="Optional title (auto-fetched from YouTube if blank)"
              className="rounded-lg border border-[#e5e0d8] bg-[#faf9f6] px-2.5 py-1.5 text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
            />
            <input
              type="text"
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value)}
              placeholder="Optional notes / key timestamps (e.g. 'Watch 10:00–25:00')"
              className="rounded-lg border border-[#e5e0d8] bg-[#faf9f6] px-2.5 py-1.5 text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
            />
          </div>
        )}

        {linkFlags.hasPlaylist && (
          <p className="flex items-center gap-1.5 text-[11px] font-medium text-[#9b1c24]">
            <ListVideo className="h-3.5 w-3.5" />
            Playlist URL detected — click <strong>Import Playlist</strong> to preview and select lectures in order.
          </p>
        )}

        {urlError && <p className="text-xs font-medium text-rose-700">{urlError}</p>}
        {importFeedback && (
          <p className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800">
            {importFeedback}
          </p>
        )}
      </form>

      {/* Playlist Preview Checklist */}
      {playlistPreview && (
        <div className="rounded-xl border border-[#9b1c24]/30 bg-white p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <ListVideo className="h-4 w-4 text-[#9b1c24]" />
                <h5 className="text-xs font-bold text-[#14171f]">
                  {playlistPreview.playlist_title || "YouTube Playlist Preview"}
                </h5>
                <span className="rounded-md bg-[#f2efe9] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#525866]">
                  {playlistPreview.items.length} videos
                </span>
              </div>
              {playlistPreview.warning && (
                <p className="mt-1 text-[11px] text-amber-800">{playlistPreview.warning}</p>
              )}
            </div>

            <button
              type="button"
              onClick={() => setPlaylistPreview(null)}
              className="rounded-lg p-1 text-[#8c857b] hover:bg-[#f2efe9]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {playlistPreview.items.length > 0 && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-y border-[#efeae2] py-2">
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedVideoIds(
                        new Set(playlistPreview.items.map((item) => item.video_id))
                      )
                    }
                    className="font-semibold text-[#9b1c24] hover:underline"
                  >
                    Select All
                  </button>
                  <span className="text-[#c8c0b4]">·</span>
                  <button
                    type="button"
                    onClick={() => setSelectedVideoIds(new Set())}
                    className="font-semibold text-[#525866] hover:underline"
                  >
                    Deselect All
                  </button>
                  <span className="font-mono text-[11px] text-[#8c857b]">
                    ({selectedVideoIds.size} selected)
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleBulkImport}
                  disabled={selectedVideoIds.size === 0 || importingBulk}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#9b1c24] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#78131a] disabled:opacity-45"
                >
                  {importingBulk ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  Import Selected ({selectedVideoIds.size}) Classes
                </button>
              </div>

              <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                {playlistPreview.items.map((item) => {
                  const checked = selectedVideoIds.has(item.video_id);
                  return (
                    <label
                      key={item.video_id}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-2.5 py-2 text-xs transition ${
                        checked
                          ? "border-[#9b1c24]/30 bg-[#9b1c24]/5"
                          : "border-[#efeae2] bg-[#faf9f6]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePreviewSelection(item.video_id)}
                        className="h-4 w-4 accent-[#9b1c24]"
                      />
                      <span className="w-7 shrink-0 font-mono text-[11px] font-bold text-[#8c857b]">
                        #{item.position_index}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-[#14171f]">{item.title}</p>
                        <p className="truncate text-[11px] text-[#525866]">
                          {item.channel_name || "YouTube"}
                          {item.duration_text ? ` · ${item.duration_text}` : ""}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Gemini 4 Hydrogen Suggestions Drawer */}
      {suggestionsError && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">{suggestionsError}</p>
      )}

      {suggestionsData && (
        <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h5 className="flex items-center gap-1.5 text-xs font-bold text-violet-950">
                <Sparkles className="h-3.5 w-3.5 text-violet-700" />
                Gemini 4 Hydrogen Class Recommendations
              </h5>
              {suggestionsData.study_tip && (
                <p className="mt-0.5 text-[11px] text-violet-900">{suggestionsData.study_tip}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSuggestionsData(null)}
              className="rounded-lg p-1 text-violet-700 hover:bg-violet-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-2">
            {suggestionsData.suggestions.map((s, idx) => (
              <div
                key={idx}
                className="flex flex-col gap-2 rounded-xl border border-violet-200/70 bg-white p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <a
                      href={s.youtube_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#14171f] hover:text-[#9b1c24] hover:underline"
                    >
                      {s.title}
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                    <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-violet-900">
                      {s.content_type.replace("_", " ")}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] font-medium text-[#525866]">
                    {s.channel_name} · {s.estimated_duration}
                  </p>
                  <p className="mt-1 text-[11px] text-[#525866]">{s.why_it_fits}</p>
                </div>

                <button
                  type="button"
                  onClick={() => handleSaveSuggestion(s, idx)}
                  disabled={savingSuggestionIdx === idx}
                  className="inline-flex shrink-0 items-center justify-center gap-1 rounded-lg bg-[#14171f] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-black disabled:opacity-50"
                >
                  {savingSuggestionIdx === idx ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Plus className="h-3 w-3" />
                  )}
                  Save to Topic
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Saved YouTube Classes — Grouped by Playlist + Standalone */}
      {classes.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[#dcd6cc] bg-white/70 px-4 py-4 text-center text-xs text-[#8c857b]">
          No YouTube classes saved for this topic yet. Paste a video or playlist link above, or click{" "}
          <strong>Suggest Classes (Gemini 4 Hydrogen)</strong>.
        </p>
      ) : (
        <div className="space-y-3">
          {/* Grouped Playlists */}
          {playlistGroups.map((group) => {
            const done = group.items.filter((i) => i.completed === 1).length;
            const pct = Math.round((done / group.items.length) * 100);
            return (
              <div
                key={group.playlistId}
                className="rounded-xl border border-[#e5e0d8] bg-white/90 p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 px-2 py-0.5 text-[10px] font-bold uppercase text-rose-800">
                      <ListVideo className="h-3 w-3" /> Playlist
                    </span>
                    <span className="truncate text-xs font-bold text-[#14171f]">
                      {group.playlistTitle}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[#f2efe9]">
                      <div
                        className="h-full rounded-full bg-emerald-600 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-[#525866]">
                      {done}/{group.items.length}
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5">{group.items.map(renderClassRow)}</div>
              </div>
            );
          })}

          {/* Standalone Classes */}
          {standaloneClasses.length > 0 && (
            <div className="space-y-1.5">
              {playlistGroups.length > 0 && (
                <p className="flex items-center gap-1 text-[11px] font-semibold uppercase text-[#8c857b]">
                  <PlayCircle className="h-3.5 w-3.5" /> Individual Classes
                </p>
              )}
              {standaloneClasses.map(renderClassRow)}
            </div>
          )}
        </div>
      )}

      {/* Generated YouTube Summary Notes */}
      {summaryError && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">{summaryError}</p>
      )}

      {(topic.youtube_summary_notes || editingSummary) && (
        <div className="rounded-xl border border-emerald-200 bg-white p-4 shadow-xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#efeae2] pb-2">
            <div>
              <h5 className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                Gemini 4 Hydrogen — Synthesized Class Summary Notes
              </h5>
              {topic.youtube_summary_updated_at && (
                <p className="text-[10px] text-[#8c857b]">
                  Updated {new Date(topic.youtube_summary_updated_at).toLocaleString()}
                </p>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setSummaryDraft(topic.youtube_summary_notes || "");
                  setEditingSummary((v) => !v);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#dcd6cc] px-2.5 py-1 text-[11px] font-semibold text-[#525866] hover:bg-[#f2efe9]"
              >
                <Pencil className="h-3 w-3" /> {editingSummary ? "Preview" : "Edit"}
              </button>
              <button
                type="button"
                onClick={handleGenerateSummary}
                disabled={completedCount === 0 || generatingSummary}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-45"
              >
                <RefreshCw className={`h-3 w-3 ${generatingSummary ? "animate-spin" : ""}`} />
                Regenerate
              </button>
            </div>
          </div>

          {editingSummary ? (
            <div className="space-y-2">
              <textarea
                rows={10}
                value={summaryDraft}
                onChange={(e) => setSummaryDraft(e.target.value)}
                className="w-full rounded-xl border border-[#dcd6cc] bg-[#faf9f6] p-3 font-mono text-xs text-[#14171f] focus:border-[#9b1c24] focus:bg-white focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingSummary(false)}
                  className="rounded-lg border border-[#dcd6cc] px-3 py-1.5 text-xs font-semibold text-[#525866]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveSummaryManual}
                  disabled={savingSummary}
                  className="rounded-lg bg-[#14171f] px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {savingSummary ? "Saving..." : "Save Summary"}
                </button>
              </div>
            </div>
          ) : (
            <div className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-xl bg-[#faf9f6] p-3.5 text-xs leading-relaxed text-[#14171f]">
              {topic.youtube_summary_notes}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
