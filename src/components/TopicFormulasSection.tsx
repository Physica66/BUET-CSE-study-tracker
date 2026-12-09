"use client";

import React, { useState } from "react";
import {
  Check,
  Copy,
  FileText,
  Loader2,
  Pencil,
  Plus,
  Sigma,
  Sparkles,
  Trash2,
} from "lucide-react";
import { formatClientApiError } from "@/lib/gemini-errors";
import { formatMathPlainUnicode } from "@/lib/math-format";
import { RichMathContent } from "./RichMathContent";
import type { Material, TopicAnalytics, TopicFormula } from "@/lib/types";

interface TopicFormulasSectionProps {
  topic: TopicAnalytics;
  formulas: TopicFormula[];
  topicMaterials: Material[];
  geminiConfigured: boolean;
  onRefresh: () => void;
  onOpenSettings: () => void;
}

export function TopicFormulasSection({
  topic,
  formulas,
  topicMaterials,
  geminiConfigured,
  onRefresh,
  onOpenSettings,
}: TopicFormulasSectionProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [latex, setLatex] = useState("");
  const [notes, setNotes] = useState("");
  const [sourceMatId, setSourceMatId] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [extractMsg, setExtractMsg] = useState<string | null>(null);
  const [extractErr, setExtractErr] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  function startEdit(f: TopicFormula) {
    setEditingId(f.id);
    setShowAdd(true);
    setTitle(f.title);
    setLatex(f.formula_latex);
    setNotes(f.conditions_or_notes || "");
    setSourceMatId(f.source_material_id ? String(f.source_material_id) : "");
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !latex.trim()) return;
    if (editingId) {
      await fetch(`/api/topics/${topic.id}/formulas/${editingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          formula_latex: latex.trim(),
          conditions_or_notes: notes.trim(),
          source_material_id: sourceMatId ? Number(sourceMatId) : null,
        }),
      });
    } else {
      await fetch(`/api/topics/${topic.id}/formulas`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          formula_latex: latex.trim(),
          conditions_or_notes: notes.trim(),
          source_material_id: sourceMatId ? Number(sourceMatId) : null,
        }),
      });
    }
    setEditingId(null);
    setShowAdd(false);
    setTitle("");
    setLatex("");
    setNotes("");
    setSourceMatId("");
    onRefresh();
  }

  async function handleDelete(id: number) {
    await fetch(`/api/topics/${topic.id}/formulas/${id}`, { method: "DELETE" });
    onRefresh();
  }

  async function handleExtractWithGemini() {
    if (!geminiConfigured) {
      onOpenSettings();
      return;
    }
    setExtracting(true);
    setExtractErr(null);
    setExtractMsg(null);
    try {
      const res = await fetch(`/api/topics/${topic.id}/formulas/extract`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Formula extraction failed");
      setExtractMsg(`Extracted ${data.insertedCount} LaTeX formulas into this topic's vault.`);
      onRefresh();
    } catch (err) {
      setExtractErr(formatClientApiError(err, "Extraction error"));
    } finally {
      setExtracting(false);
    }
  }

  async function copyLatex(id: number, formula: string) {
    try {
      await navigator.clipboard.writeText(formatMathPlainUnicode(formula));
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Ignore clipboard failure
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sigma className="h-4 w-4 text-[#9b1c24]" />
          <h4 className="text-xs font-bold uppercase tracking-wide text-[#14171f]">
            Per-Topic Formula Vault ({formulas.length})
          </h4>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setTitle("");
              setLatex("");
              setNotes("");
              setSourceMatId("");
              setShowAdd((v) => !v);
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-[#dcd6cc] bg-white px-3 py-1.5 text-xs font-semibold text-[#14171f] hover:bg-[#f2efe9]"
          >
            <Plus className="h-3.5 w-3.5" /> Add Formula
          </button>
          <button
            type="button"
            onClick={handleExtractWithGemini}
            disabled={extracting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#78131a] disabled:opacity-50"
          >
            {extracting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {extracting ? "Scanning Slides & Notes..." : "Extract Formulas with Gemini 4 Hydrogen"}
          </button>
        </div>
      </div>

      {extractErr && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">{extractErr}</p>
      )}
      {extractMsg && (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
          {extractMsg}
        </p>
      )}

      {showAdd && (
        <form
          onSubmit={handleSave}
          className="rounded-xl border border-[#e5e0d8] bg-white p-4 space-y-2.5"
        >
          <div className="grid gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Formula title (e.g. Projection Matrix onto Column Space)"
              className="rounded-lg border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
            />
            <select
              value={sourceMatId}
              onChange={(e) => setSourceMatId(e.target.value)}
              className="rounded-lg border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs"
            >
              <option value="">Source slide/note (optional)</option>
              {topicMaterials.map((m) => (
                <option key={m.id} value={m.id}>
                  [{m.kind}] {m.title}
                </option>
              ))}
            </select>
          </div>
          <input
            type="text"
            required
            value={latex}
            onChange={(e) => setLatex(e.target.value)}
            placeholder="LaTeX expression (e.g. P = A(A^T A)^{-1}A^T )"
            className="w-full rounded-lg border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 font-mono text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
          />
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Applicability conditions, edge cases, variable meanings..."
            className="w-full rounded-lg border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowAdd(false);
                setEditingId(null);
              }}
              className="rounded-lg border border-[#dcd6cc] px-3 py-1.5 text-xs font-semibold text-[#525866]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#14171f] px-3.5 py-1.5 text-xs font-semibold text-white"
            >
              {editingId ? "Update Formula" : "Save Formula"}
            </button>
          </div>
        </form>
      )}

      {formulas.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[#dcd6cc] bg-white/70 p-6 text-center text-xs text-[#8c857b]">
          No formulas saved for this topic yet. Add one manually or click{" "}
          <strong>Extract Formulas with Gemini 4 Hydrogen</strong> to scan your slides and notes.
        </p>
      ) : (
        <div className="grid gap-2.5 sm:grid-cols-2">
          {formulas.map((f) => (
            <div
              key={f.id}
              className="flex flex-col justify-between rounded-xl border border-[#e5e0d8] bg-white p-3.5 shadow-xs"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h5 className="text-xs font-bold text-[#14171f]">{f.title}</h5>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => copyLatex(f.id, f.formula_latex)}
                      title="Copy LaTeX"
                      className="rounded p-1 text-[#8c857b] hover:bg-[#f2efe9] hover:text-[#14171f]"
                    >
                      {copiedId === f.id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(f)}
                      title="Edit formula"
                      className="rounded p-1 text-[#8c857b] hover:bg-[#f2efe9] hover:text-[#14171f]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(f.id)}
                      title="Delete formula"
                      className="rounded p-1 text-[#8c857b] hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mt-2 overflow-x-auto rounded-lg border border-[#efeae2] bg-[#faf9f6] px-3 py-2.5 text-sm font-semibold text-[#9b1c24]">
                  <RichMathContent text={f.formula_latex} inline />
                </div>

                {f.conditions_or_notes && (
                  <div className="mt-2 text-[11px] leading-relaxed text-[#525866]">
                    <RichMathContent text={f.conditions_or_notes} inline />
                  </div>
                )}
              </div>

              {f.source_material_title && (
                <p className="mt-2 inline-flex items-center gap-1 text-[10px] font-medium text-[#8c857b]">
                  <FileText className="h-3 w-3" /> {f.source_material_title}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
