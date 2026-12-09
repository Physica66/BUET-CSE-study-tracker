"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Archive,
  Check,
  Copy,
  Database,
  Download,
  FolderSearch,
  Key,
  Loader2,
  RefreshCw,
  Smartphone,
  Sparkles,
  Wifi,
  X,
} from "lucide-react";
import type { LocalBackupInfo } from "@/lib/types";

interface ModelOption {
  id: string;
  label: string;
  description: string;
}

interface NetworkInfo {
  port: string;
  primaryUrl: string | null;
  bonjourUrl: string;
  lanUrls: string[];
}

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  onUpdated: () => void;
}

const FALLBACK_MODELS: ModelOption[] = [
  {
    id: "gemini-4-hydrogen",
    label: "Gemini 4 Hydrogen",
    description: "Default — Fast, multimodal, ideal for PDF tagging, notes & tutoring",
  },
  {
    id: "gemini-4-neon",
    label: "Gemini 4 Neon",
    description: "Frontier reasoning — best for tough proofs, derivations & gap analysis",
  },
  {
    id: "gemini-4-argon",
    label: "Gemini 4 Argon",
    description: "Extended multi-step reasoning",
  },
  {
    id: "gemini-4-carbon",
    label: "Gemini 4 Carbon",
    description: "Flagship deep reasoning",
  },
];

export function SettingsModal({ open, onClose, onUpdated }: SettingsModalProps) {
  const [apiKey, setApiKey] = useState("");
  const [maskedKey, setMaskedKey] = useState<string | null>(null);
  const [configured, setConfigured] = useState(false);
  const [model, setModel] = useState("gemini-4-hydrogen");
  const [fallbackModel, setFallbackModel] = useState("auto");
  const [availableModels, setAvailableModels] = useState<ModelOption[]>(FALLBACK_MODELS);
  const [network, setNetwork] = useState<NetworkInfo | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncingModels, setSyncingModels] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [backups, setBackups] = useState<LocalBackupInfo[]>([]);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [includeSeniorInAi, setIncludeSeniorInAi] = useState(false);
  const [scanningArchive, setScanningArchive] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFeedback(null);
    fetch("/api/settings")
      .then((r) => r.json())
      .then((data) => {
        setConfigured(Boolean(data.configured));
        setMaskedKey(data.maskedKey || null);
        if (data.model) setModel(data.model);
        if (data.fallbackModel) setFallbackModel(data.fallbackModel);
        setIncludeSeniorInAi(Boolean(data.includeSeniorArchiveInAi));
        if (Array.isArray(data.availableModels) && data.availableModels.length > 0) {
          setAvailableModels(data.availableModels);
        }
      })
      .catch(() => {});

    fetch("/api/network")
      .then((r) => r.json())
      .then((data) => setNetwork(data))
      .catch(() => {});

    fetch("/api/backup")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.backups)) setBackups(data.backups);
      })
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  async function handleToggleSeniorInAi() {
    const next = !includeSeniorInAi;
    setIncludeSeniorInAi(next);
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ includeSeniorArchiveInAi: next }),
    });
    if (res.ok) {
      setFeedback(
        next
          ? "AI Context now includes [Senior Archive] materials (routines & live alerts stay strictly Current Batch)."
          : "AI Context restricted to Current Batch materials only."
      );
      onUpdated();
    }
  }

  async function handleScanLocalFolders() {
    setScanningArchive(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/archive/scan", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Folder scan failed");
      const r = data.report;
      setFeedback(
        `Scanned ${r.coursesScanned} local course folders: +${r.totalAdded} new [Senior Archive] files indexed (${r.totalSkippedDuplicates} duplicates skipped; ${r.totalSeniorArchiveFiles} total).`
      );
      onUpdated();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to scan local folders");
    } finally {
      setScanningArchive(false);
    }
  }

  async function handleCreateBackup() {
    setCreatingBackup(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/backup", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Backup failed");
      setBackups((prev) => [data.backup, ...prev]);
      setFeedback(`Backup saved locally at ${data.backup.relative_path}`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to create backup");
    } finally {
      setCreatingBackup(false);
    }
  }

  async function copyUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      setTimeout(() => setCopiedUrl(null), 2000);
    } catch {
      // Fallback ignored
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const payload: Record<string, string> = { model, fallbackModel };
      if (apiKey.trim()) payload.apiKey = apiKey.trim();
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save settings");
      setConfigured(Boolean(data.configured));
      setMaskedKey(data.maskedKey || null);
      setApiKey("");
      setFeedback(
        `Saved! Primary: ${data.model} · Fallback: ${
          data.fallbackModel === "auto"
            ? "Auto (Non-Lite Only)"
            : data.fallbackModel === "none"
            ? "Disabled (Strict Primary)"
            : data.fallbackModel
        }.`
      );
      onUpdated();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Error saving settings");
    } finally {
      setSaving(false);
    }
  }

  async function handleSyncModels() {
    setSyncingModels(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync_models" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not fetch account models");
      if (Array.isArray(data.discovered) && data.discovered.length > 0) {
        const merged = [...FALLBACK_MODELS];
        const existingIds = new Set(merged.map((m) => m.id));
        for (const item of data.discovered as ModelOption[]) {
          if (!existingIds.has(item.id)) {
            merged.push(item);
            existingIds.add(item.id);
          }
        }
        setAvailableModels(merged);
        setFeedback(`Synced ${data.discovered.length} Gemini models from your account.`);
      } else {
        setFeedback("No additional Gemini models returned by your API key.");
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to sync account models");
    } finally {
      setSyncingModels(false);
    }
  }

  async function handleClearKey() {
    setSaving(true);
    try {
      await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey: "" }),
      });
      setConfigured(false);
      setMaskedKey(null);
      setFeedback("Stored API key cleared.");
      onUpdated();
    } finally {
      setSaving(false);
    }
  }

  async function handleLoadDemo() {
    setLoadingDemo(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "load_demo" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load demo data");
      setFeedback(
        data.questionsAdded || data.sessionalsAdded
          ? `Loaded ${data.questionsAdded} past Term Final questions and ${data.sessionalsAdded} sessional milestones!`
          : "Sample data is already loaded in your workspace."
      );
      onUpdated();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to load demo data");
    } finally {
      setLoadingDemo(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-[#e5e0d8] bg-white shadow-2xl sm:rounded-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#e5e0d8] bg-white px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#9b1c24]/10 text-[#9b1c24]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#14171f]">
                AI & Device Settings
              </h2>
              <p className="text-xs text-[#525866]">
                Gemini 4 Hydrogen · iPad & Mobile LAN Sync
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#525866] hover:bg-[#f2efe9] hover:text-[#14171f]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Connect iPad & Mobile Section */}
        {network && (
          <div className="border-b border-[#e5e0d8] bg-[#faf9f6] px-5 py-4 sm:px-6">
            <div className="flex items-center gap-2 text-xs font-bold text-[#14171f]">
              <Smartphone className="h-4 w-4 text-[#9b1c24]" />
              Open on iPad & Phone (Same Wi-Fi)
            </div>
            <p className="mt-1 text-xs text-[#525866]">
              Open either link in Safari/Chrome on your iPad or phone — all notes, PDFs, and progress stay synced live with your Mac.
            </p>
            <div className="mt-2.5 space-y-2">
              {network.primaryUrl && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[#e5e0d8] bg-white px-3 py-2">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-[#8c857b]">
                      <Wifi className="h-3 w-3 text-emerald-600" /> Wi-Fi IP Address
                    </p>
                    <p className="truncate font-mono text-xs font-bold text-[#14171f]">
                      {network.primaryUrl}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyUrl(network.primaryUrl!)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#dcd6cc] px-2.5 py-1.5 text-[11px] font-semibold text-[#14171f] hover:bg-[#f2efe9]"
                  >
                    {copiedUrl === network.primaryUrl ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-600" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" /> Copy
                      </>
                    )}
                  </button>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#e5e0d8] bg-white px-3 py-2">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase text-[#8c857b]">
                    Apple Bonjour (iPad / iPhone — never changes)
                  </p>
                  <p className="truncate font-mono text-xs font-bold text-[#14171f]">
                    {network.bonjourUrl}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => copyUrl(network.bonjourUrl)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#dcd6cc] px-2.5 py-1.5 text-[11px] font-semibold text-[#14171f] hover:bg-[#f2efe9]"
                >
                  {copiedUrl === network.bonjourUrl ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-600" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy
                    </>
                  )}
                </button>
              </div>
            </div>
            <p className="mt-2 text-[11px] text-[#525866]">
              <strong>Install as an iPad/iPhone app:</strong> Open in Safari → tap <strong>Share</strong> → <strong>Add to Home Screen</strong>.
            </p>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-5 p-5 sm:p-6">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wide text-[#525866]">
                Gemini API Key
              </label>
              {configured && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                  <Check className="h-3 w-3" /> Active ({maskedKey})
                </span>
              )}
            </div>
            <div className="relative">
              <Key className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#8c857b]" />
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={
                  configured
                    ? "Enter a new key to replace current key..."
                    : "AIzaSy... (from Google AI Studio)"
                }
                className="w-full rounded-xl border border-[#dcd6cc] bg-[#faf9f6] py-2 pl-9 pr-3 text-sm text-[#14171f] focus:border-[#9b1c24] focus:bg-white focus:outline-none"
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-xs text-[#525866]">
              <span>Used for PDF auto-tagging, note checking, gap analysis & tutor.</span>
              {configured && (
                <button
                  type="button"
                  onClick={handleClearKey}
                  className="font-medium text-[#9b1c24] hover:underline"
                >
                  Clear key
                </button>
              )}
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wide text-[#525866]">
                Primary Gemini Model
              </label>
              {configured && (
                <button
                  type="button"
                  onClick={handleSyncModels}
                  disabled={syncingModels}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#9b1c24] hover:underline disabled:opacity-50"
                >
                  {syncingModels ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3 w-3" />
                  )}
                  Sync Account Models
                </button>
              )}
            </div>
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="w-full rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-sm text-[#14171f] focus:border-[#9b1c24] focus:bg-white focus:outline-none"
            >
              {availableModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} ({m.id})
                </option>
              ))}
              {!availableModels.some((m) => m.id === model) && (
                <option value={model}>{model}</option>
              )}
            </select>
            <p className="mt-1.5 text-xs text-[#525866]">
              {availableModels.find((m) => m.id === model)?.description ||
                "Custom Gemini API model identifier."}
            </p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#525866]">
              Fallback Model on 503 / 429 High Demand
            </label>
            <select
              value={fallbackModel}
              onChange={(e) => setFallbackModel(e.target.value)}
              className="w-full rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-sm text-[#14171f] focus:border-[#9b1c24] focus:bg-white focus:outline-none"
            >
              <option value="auto">
                Auto — Non-Lite Capability Models Only (Recommended)
              </option>
              <option value="none">Disabled — Strict Primary Only (Never Fall Back)</option>
              {availableModels
                .filter((m) => m.id !== model)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} ({m.id})
                  </option>
                ))}
            </select>
            <p className="mt-1.5 text-xs text-[#525866]">
              Retries primary with exponential backoff + jitter first. Never silently falls back to a lightweight &ldquo;lite&rdquo; model unless you explicitly pick one above.
            </p>
            {(/\blite\b/i.test(model) || /\blite\b/i.test(fallbackModel)) && (
              <div className="mt-2 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                <span>
                  <strong>Lightweight &ldquo;lite&rdquo; model selected:</strong> Lite models may return fewer questions or shallower solutions on dense PDFs &amp; diagrams. Fallback items are always badged so you can re-extract on <code className="font-mono">gemini-4-hydrogen</code> later.
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#dcd6cc] px-4 py-2 text-sm font-medium text-[#525866] hover:bg-[#f2efe9]"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-[#9b1c24] px-4 py-2 text-sm font-semibold text-white hover:bg-[#78131a] disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save AI Settings"}
            </button>
          </div>
        </form>

        {/* Local Senior Archive Folder Scanner & Source Isolation */}
        <div className="border-t border-[#e5e0d8] bg-amber-50/40 px-5 py-4 sm:px-6 space-y-3">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <FolderSearch className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
              <div>
                <p className="text-xs font-bold text-[#14171f]">
                  Local Senior Archive Scanner & Source Isolation
                </p>
                <p className="text-xs text-[#525866]">
                  Indexes downloaded senior course folders inside <code className="font-mono text-[11px]">Study Tracker/</code> as <code className="font-mono text-[11px]">[Senior Archive]</code> without touching current-batch routines, progress, or solve logs.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleScanLocalFolders}
              disabled={scanningArchive}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-950 disabled:opacity-50"
            >
              {scanningArchive ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FolderSearch className="h-3.5 w-3.5" />
              )}
              {scanningArchive ? "Scanning..." : "Scan Course Folders"}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-white px-3.5 py-2.5">
            <div className="text-xs">
              <p className="font-semibold text-[#14171f]">
                Include [Senior Archive] in AI Context
              </p>
              <p className="text-[11px] text-[#525866]">
                Off by default. Live clocks, next-class alerts, and daily routine plans ALWAYS stay strictly Current Batch.
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleSeniorInAi}
              className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                includeSeniorInAi
                  ? "bg-emerald-600 text-white hover:bg-emerald-700"
                  : "border border-[#dcd6cc] bg-[#faf9f6] text-[#525866] hover:bg-[#f2efe9]"
              }`}
            >
              {includeSeniorInAi ? "ON" : "OFF"}
            </button>
          </div>
        </div>

        {/* Local Backup Snapshot Section */}
        <div className="border-t border-[#e5e0d8] bg-white px-5 py-4 sm:px-6 space-y-3">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <Archive className="mt-0.5 h-4 w-4 shrink-0 text-[#9b1c24]" />
              <div>
                <p className="text-xs font-bold text-[#14171f]">
                  Local Backup Snapshot (.zip)
                </p>
                <p className="text-xs text-[#525866]">
                  Packages SQLite DB + <code className="font-mono text-[11px]">./data/uploads/</code> inside <code className="font-mono text-[11px]">./backups/</code> on your Mac.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCreateBackup}
              disabled={creatingBackup}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#14171f] px-3.5 py-2 text-xs font-semibold text-white hover:bg-black disabled:opacity-50"
            >
              {creatingBackup ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Archive className="h-3.5 w-3.5" />
              )}
              {creatingBackup ? "Zipping..." : "Create Backup (.zip)"}
            </button>
          </div>

          {backups.length > 0 && (
            <div className="max-h-32 space-y-1.5 overflow-y-auto">
              {backups.slice(0, 5).map((b) => (
                <div
                  key={b.filename}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#efeae2] bg-[#faf9f6] px-3 py-1.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono text-[11px] font-semibold text-[#14171f]">
                      {b.filename}
                    </p>
                    <p className="text-[10px] text-[#8c857b]">
                      {(b.size_bytes / 1024).toFixed(1)} KB ·{" "}
                      {new Date(b.created_at).toLocaleString()}
                    </p>
                  </div>
                  <a
                    href={`/api/backup/${encodeURIComponent(b.filename)}`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#dcd6cc] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#14171f] hover:bg-[#f2efe9]"
                  >
                    <Download className="h-3 w-3" /> Download
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="border-t border-[#e5e0d8] bg-[#faf9f6] px-5 py-4 pb-safe sm:px-6 sm:rounded-b-2xl">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <Database className="mt-0.5 h-4 w-4 shrink-0 text-[#9b1c24]" />
              <div>
                <p className="text-xs font-semibold text-[#14171f]">
                  Want to preview Topic Analytics right away?
                </p>
                <p className="text-xs text-[#525866]">
                  Populate realistic BUET CSE 1-2 past Term Final questions & lab milestones.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLoadDemo}
              disabled={loadingDemo}
              className="shrink-0 rounded-xl border border-[#9b1c24]/30 bg-white px-3 py-2 text-xs font-semibold text-[#9b1c24] hover:bg-[#9b1c24]/5 disabled:opacity-50"
            >
              {loadingDemo ? "Loading..." : "Load Sample Data"}
            </button>
          </div>
          {feedback && (
            <p className="mt-2.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800">
              {feedback}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
