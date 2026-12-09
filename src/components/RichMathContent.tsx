"use client";

import React, { useMemo } from "react";
import {
  normalizeMathText,
  parseInlineMathTokens,
  parseRichMathBlocks,
  type InlineMathToken,
} from "@/lib/math-format";

interface RichMathContentProps {
  text: string;
  inline?: boolean;
  className?: string;
}

function renderTokens(tokens: InlineMathToken[], keyPrefix: string): React.ReactNode {
  return tokens.map((token, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (token.kind) {
      case "text":
        return <React.Fragment key={key}>{token.value}</React.Fragment>;
      case "strong":
        return (
          <strong key={key} className="font-bold">
            {renderTokens(token.children, key)}
          </strong>
        );
      case "code":
        return (
          <code
            key={key}
            className="rounded bg-black/5 px-1.5 py-0.5 font-mono text-[0.92em]"
          >
            {token.value}
          </code>
        );
      case "sup":
        return (
          <sup key={key} className="ml-[0.5px] text-[0.76em] leading-none font-semibold">
            {renderTokens(token.children, key)}
          </sup>
        );
      case "sub":
        return (
          <sub key={key} className="ml-[0.5px] text-[0.76em] leading-none font-medium">
            {renderTokens(token.children, key)}
          </sub>
        );
      case "frac":
        return (
          <span key={key} className="math-frac">
            <span className="math-frac-num">{renderTokens(token.num, `${key}-n`)}</span>
            <span className="math-frac-den">{renderTokens(token.den, `${key}-d`)}</span>
          </span>
        );
      case "sqrt":
        return (
          <span key={key} className="inline-flex items-baseline">
            <span className="mr-0.5 font-serif text-[1.08em]">√</span>
            <span className="border-t border-current px-0.5 leading-tight">
              {renderTokens(token.children, `${key}-r`)}
            </span>
          </span>
        );
    }
  });
}

export function RichMathContent({ text, inline = false, className = "" }: RichMathContentProps) {
  const inlineTokens = useMemo(() => {
    if (!inline) return null;
    return parseInlineMathTokens(normalizeMathText(text));
  }, [text, inline]);

  const blocks = useMemo(() => {
    if (inline) return null;
    return parseRichMathBlocks(text);
  }, [text, inline]);

  if (!text) return null;

  if (inline && inlineTokens) {
    return <span className={className}>{renderTokens(inlineTokens, "in")}</span>;
  }

  if (!blocks || blocks.length === 0) return null;

  return (
    <div className={`space-y-2 leading-relaxed ${className}`}>
      {blocks.map((block, bIdx) => {
        const key = `b-${bIdx}`;
        if (block.kind === "code") {
          return (
            <pre
              key={key}
              className="overflow-x-auto rounded-xl border border-[#e5e0d8] bg-[#14171f] p-3 font-mono text-[11px] leading-relaxed text-slate-100"
            >
              {block.lang && (
                <div className="mb-1.5 text-[9px] font-bold uppercase tracking-wider text-slate-400">
                  {block.lang}
                </div>
              )}
              <code>{block.content}</code>
            </pre>
          );
        }

        if (block.kind === "heading") {
          const sizeCls =
            block.level === 1
              ? "text-sm font-extrabold"
              : block.level === 2
              ? "text-[13px] font-bold"
              : "text-xs font-bold";
          return (
            <p key={key} className={`${sizeCls} pt-1`}>
              {renderTokens(block.tokens, key)}
            </p>
          );
        }

        if (block.kind === "ul") {
          return (
            <ul key={key} className="list-disc space-y-1 pl-4">
              {block.items.map((itemTokens, iIdx) => (
                <li key={`${key}-li-${iIdx}`}>
                  {renderTokens(itemTokens, `${key}-li-${iIdx}`)}
                </li>
              ))}
            </ul>
          );
        }

        if (block.kind === "table") {
          return (
            <div
              key={key}
              className="overflow-x-auto rounded-xl border border-[#e5e0d8] bg-white shadow-2xs"
            >
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#e5e0d8] bg-[#faf9f6]">
                    {block.headers.map((hTokens, hIdx) => (
                      <th
                        key={`${key}-th-${hIdx}`}
                        className="px-3 py-2 font-bold text-[#14171f] whitespace-nowrap"
                      >
                        {renderTokens(hTokens, `${key}-th-${hIdx}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#efeae2]">
                  {block.rows.map((rowCells, rIdx) => (
                    <tr key={`${key}-tr-${rIdx}`} className="hover:bg-[#fcfbf9]">
                      {rowCells.map((cellTokens, cIdx) => (
                        <td key={`${key}-td-${rIdx}-${cIdx}`} className="px-3 py-1.5 text-[#14171f]">
                          {renderTokens(cellTokens, `${key}-td-${rIdx}-${cIdx}`)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        if (block.kind === "ol") {
          return (
            <ol key={key} className="list-decimal space-y-1 pl-4">
              {block.items.map((itemTokens, iIdx) => (
                <li key={`${key}-ol-${iIdx}`}>
                  {renderTokens(itemTokens, `${key}-ol-${iIdx}`)}
                </li>
              ))}
            </ol>
          );
        }

        return (
          <p key={key} className="leading-relaxed">
            {renderTokens(block.tokens, key)}
          </p>
        );
      })}
    </div>
  );
}
