"use client";

import React from "react";
import { ExternalLink, Image as ImageIcon, Table2 } from "lucide-react";
import { RichMathContent } from "./RichMathContent";
import type { TermFinalQuestion } from "@/lib/types";

interface QuestionVisualsBlockProps {
  question: TermFinalQuestion;
  compact?: boolean;
}

export function QuestionVisualsBlock({ question, compact = false }: QuestionVisualsBlockProps) {
  const tablesMd = (question.tables_md || "").trim();
  const figDesc = (question.figure_description || "").trim();
  const figDiag = (question.figure_diagram || "").trim();
  const figImages = Array.isArray(question.figure_images)
    ? question.figure_images.filter((u) => typeof u === "string" && u.trim().length > 0)
    : [];

  if (!tablesMd && !figDesc && !figDiag && figImages.length === 0) {
    return null;
  }

  return (
    <div className={`mt-2.5 space-y-2.5 ${compact ? "text-[11px]" : "text-xs"}`}>
      {/* Structured Extracted Table Data */}
      {tablesMd && (
        <div className="rounded-xl border border-sky-200/80 bg-sky-50/35 p-3 space-y-1.5">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-sky-900">
            <Table2 className="h-3.5 w-3.5 text-sky-700" />
            Extracted Table Data
          </div>
          <RichMathContent text={tablesMd} />
        </div>
      )}

      {/* Extracted Figure / Drawing / Diagram */}
      {(figImages.length > 0 || figDesc || figDiag) && (
        <div className="rounded-xl border border-violet-200/80 bg-violet-50/35 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-violet-950">
              <ImageIcon className="h-3.5 w-3.5 text-violet-700" />
              Figure / Diagram
              {question.page_number ? ` (PDF Page ${question.page_number})` : ""}
            </span>
            {figImages.length > 0 && (
              <a
                href={figImages[0]}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-violet-800 hover:underline"
              >
                Open Full Image <ExternalLink className="h-2.5 w-2.5" />
              </a>
            )}
          </div>

          {figImages.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {figImages.map((src, idx) => (
                <a
                  key={idx}
                  href={src}
                  target="_blank"
                  rel="noreferrer"
                  className="block overflow-hidden rounded-lg border border-violet-200 bg-white shadow-2xs transition hover:border-violet-400"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={src}
                    alt={figDesc || `Figure for ${question.question_part}`}
                    className={`${compact ? "max-h-44" : "max-h-64"} w-auto max-w-full object-contain`}
                  />
                </a>
              ))}
            </div>
          )}

          {figDiag && (
            <pre className="overflow-x-auto rounded-lg border border-violet-200/70 bg-white p-2.5 font-mono text-[11px] leading-snug text-[#14171f]">
              <code>{figDiag}</code>
            </pre>
          )}

          {figDesc && (
            <div className="rounded-lg bg-white/80 px-2.5 py-2 text-[11px] leading-relaxed text-[#374151] border border-violet-100">
              <strong className="text-violet-950">Diagram Details: </strong>
              <RichMathContent text={figDesc} inline />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
