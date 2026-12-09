"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  ClipboardList,
  FileText,
  HelpCircle,
  Loader2,
  Search,
  Sigma,
  X,
  Youtube,
} from "lucide-react";
import type { GlobalSearchResult } from "@/lib/types";

interface GlobalSearchBarProps {
  onSelectResult: (result: GlobalSearchResult) => void;
}

const CAT_ICON: Record<GlobalSearchResult["category"], React.ComponentType<{ className?: string }>> = {
  topic: BookOpen,
  material: FileText,
  youtube: Youtube,
  formula: Sigma,
  question: HelpCircle,
  debrief: ClipboardList,
};

const CAT_LABEL: Record<GlobalSearchResult["category"], string> = {
  topic: "Topic",
  material: "Slide/Note",
  youtube: "YouTube",
  formula: "Formula",
  question: "Question",
  debrief: "Debrief",
};

export function GlobalSearchBar({ onSelectResult }: GlobalSearchBarProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GlobalSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  // Keyboard shortcut Cmd+K / Ctrl+K
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Close on click outside
  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`);
        if (res.ok) {
          const data = await res.json();
          setResults(data.results || []);
        }
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [query]);

  return (
    <div ref={wrapRef} className="relative mb-4">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-[#8c857b]" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder="Search topics, slides, YouTube notes, formulas, Term Final/CT/Lab Quiz questions, debriefs... (⌘K)"
          className="w-full rounded-2xl border border-[#e5e0d8] bg-white py-2.5 pl-10 pr-10 text-xs text-[#14171f] shadow-xs placeholder:text-[#8c857b] focus:border-[#9b1c24] focus:outline-none"
        />
        {loading ? (
          <Loader2 className="absolute right-3.5 top-2.5 h-4 w-4 animate-spin text-[#9b1c24]" />
        ) : query ? (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setResults([]);
            }}
            className="absolute right-3 top-2 rounded p-0.5 text-[#8c857b] hover:bg-[#f2efe9]"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {open && query.trim().length >= 2 && (
        <div className="absolute inset-x-0 top-full z-40 mt-1.5 max-h-96 overflow-y-auto rounded-2xl border border-[#e5e0d8] bg-white p-2 shadow-xl">
          {results.length === 0 && !loading ? (
            <p className="px-3 py-5 text-center text-xs text-[#8c857b]">
              No matches found for &ldquo;{query}&rdquo;.
            </p>
          ) : (
            <div className="divide-y divide-[#efeae2]">
              {results.map((r) => {
                const Icon = CAT_ICON[r.category];
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      onSelectResult(r);
                      setOpen(false);
                      setQuery("");
                    }}
                    className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition hover:bg-[#faf9f6]"
                  >
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#f2efe9] text-[#525866]">
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-[#14171f] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                          {r.course_code}
                        </span>
                        <span className="rounded bg-[#9b1c24]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#9b1c24]">
                          {CAT_LABEL[r.category]}
                        </span>
                        <span className="truncate text-xs font-bold text-[#14171f]">
                          {r.title}
                        </span>
                      </div>
                      {r.snippet && (
                        <p className="mt-0.5 line-clamp-1 text-[11px] text-[#525866]">
                          {r.snippet}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
