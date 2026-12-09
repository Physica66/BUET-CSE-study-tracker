"use client";

import React from "react";
import type { AnimeNerdExpression, AnimePersona } from "@/lib/types";

interface AnimeNerdAvatarProps {
  persona: AnimePersona;
  expression: AnimeNerdExpression;
  isSpeaking?: boolean;
  resolved?: boolean;
  onSelectPersona: (persona: AnimePersona) => void;
  onPreviewExpression?: (expression: AnimeNerdExpression) => void;
}

const EXPRESSION_META: Record<
  AnimeNerdExpression,
  { label: string; badgeCls: string; caption: string }
> = {
  thinking: {
    label: "Thinking",
    badgeCls: "bg-indigo-100 text-indigo-800 border-indigo-200",
    caption: "Tracing your doubt step by step...",
  },
  explaining: {
    label: "Explaining",
    badgeCls: "bg-sky-100 text-sky-800 border-sky-200",
    caption: "Breaking the logic down cleanly!",
  },
  focused_glasses: {
    label: "Glasses Push-Up",
    badgeCls: "bg-amber-100 text-amber-900 border-amber-200",
    caption: "Aha! Catching the subtle exam trick...",
  },
  encouraging: {
    label: "Encouraging",
    badgeCls: "bg-emerald-100 text-emerald-800 border-emerald-200",
    caption: "Nice catch — you're getting it!",
  },
  checking_understanding: {
    label: "Checking In",
    badgeCls: "bg-rose-100 text-rose-800 border-rose-200",
    caption: "Does that step click now?",
  },
};

export function AnimeNerdAvatar({
  persona,
  expression,
  isSpeaking = false,
  resolved = false,
  onSelectPersona,
  onPreviewExpression,
}: AnimeNerdAvatarProps) {
  const effectiveExpr: AnimeNerdExpression = resolved && !isSpeaking ? "encouraging" : expression;
  const meta = EXPRESSION_META[effectiveExpr];
  const isMale = persona === "male";

  const isGlassesPush = effectiveExpr === "focused_glasses";
  const isThinking = effectiveExpr === "thinking";
  const isEncouraging = effectiveExpr === "encouraging";
  const isChecking = effectiveExpr === "checking_understanding";
  const isExplaining = effectiveExpr === "explaining";

  // Palette per character
  const hairDark = isMale ? "#151b2c" : "#22142e";
  const hairMain = isMale ? "#1e2740" : "#301d42";
  const hairMid = isMale ? "#2c395c" : "#492d63";
  const hairSheen = isMale ? "#5b76ad" : "#8c5eb5";
  const eyeColor = isMale ? "#2563eb" : "#9b1c24";
  const outfitColor = isMale ? "#1e3a5f" : "#7c1d38";
  const outfitDark = isMale ? "#152b47" : "#5e1329";
  const accentColor = isMale ? "#38bdf8" : "#f472b6";

  const skinFill = "#ffe8d6";
  const skinShadow = "#f2c8a8";
  const skinStroke = "#cf9b78";

  return (
    <div className="flex flex-col items-center rounded-2xl border border-[#e5e0d8] bg-gradient-to-b from-[#faf9f6] to-white p-3.5 shadow-xs">
      {/* Male / Female Duo Switcher */}
      <div className="mb-2 flex w-full items-center justify-between gap-1.5">
        <div className="inline-flex rounded-xl border border-[#e5e0d8] bg-[#f2efe9] p-0.5 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => onSelectPersona("male")}
            className={`rounded-lg px-2.5 py-1 transition ${
              isMale
                ? "bg-[#14171f] text-white shadow-xs"
                : "text-[#525866] hover:text-[#14171f]"
            }`}
          >
            Male · Kenji
          </button>
          <button
            type="button"
            onClick={() => onSelectPersona("female")}
            className={`rounded-lg px-2.5 py-1 transition ${
              !isMale
                ? "bg-[#9b1c24] text-white shadow-xs"
                : "text-[#525866] hover:text-[#14171f]"
            }`}
          >
            Female · Aoi
          </button>
        </div>

        <span
          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.badgeCls}`}
        >
          {resolved && !isSpeaking ? "Concept Clear!" : meta.label}
        </span>
      </div>

      {/* Animated Anime Nerd SVG Character */}
      <div className="relative flex h-44 w-48 items-center justify-center overflow-hidden rounded-xl border border-[#efeae2] bg-gradient-to-br from-[#f6f3ec] via-white to-[#f0ece4]">
        <svg
          viewBox="0 0 200 185"
          className="h-full w-full"
          role="img"
          aria-label={
            isMale ? "Kenji anime study nerd with glasses" : "Aoi anime study nerd with glasses"
          }
        >
          <defs>
            <linearGradient id={`bg-${persona}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={isMale ? "#eff6ff" : "#fdf2f8"} />
              <stop offset="100%" stopColor="#faf9f6" />
            </linearGradient>
            <linearGradient id={`hair-grad-${persona}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={hairMid} />
              <stop offset="55%" stopColor={hairMain} />
              <stop offset="100%" stopColor={hairDark} />
            </linearGradient>
            <linearGradient id={`glint-${persona}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
              <stop offset="50%" stopColor="#ffffff" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
            </linearGradient>
          </defs>

          <rect x="0" y="0" width="200" height="185" fill={`url(#bg-${persona})`} />

          {/* Floating anime mood accents */}
          {isThinking && (
            <g className="thought-float">
              <circle cx="163" cy="48" r="3" fill="#6366f1" opacity="0.55" />
              <circle cx="171" cy="38" r="4.5" fill="#6366f1" opacity="0.72" />
              <text x="167" y="28" fontSize="13" fontWeight="bold" fill="#4f46e5">
                ?
              </text>
            </g>
          )}
          {isEncouraging && (
            <g className="thought-float">
              <path
                d="M166 25 L169 32 L176 35 L169 38 L166 45 L163 38 L156 35 L163 32 Z"
                fill="#10b981"
              />
              <path
                d="M34 36 L36 41 L41 43 L36 45 L34 50 L32 45 L27 43 L32 41 Z"
                fill="#f59e0b"
              />
            </g>
          )}
          {isChecking && (
            <g className="thought-float">
              <rect x="150" y="18" width="40" height="21" rx="10.5" fill="#fff1f2" stroke="#fda4af" />
              <text x="158" y="32" fontSize="10.5" fontWeight="bold" fill="#be123c">
                Clear?
              </text>
            </g>
          )}
          {isGlassesPush && (
            <g className="thought-float">
              <path
                d="M167 23 L170 31 L178 34 L170 37 L167 45 L164 37 L156 34 L164 31 Z"
                fill="#f59e0b"
              />
            </g>
          )}

          {/* Character Body Wrapper */}
          <g className={isChecking || isEncouraging ? "teacher-nod" : "teacher-breathe"}>
            {/* LAYER 1: Back Hair Silhouette (Volume & Nape Tufts) */}
            {isMale ? (
              <g>
                {/* Layered spiky back hair & nape tufts */}
                <path
                  d="M52 72 C48 92, 51 112, 59 124 L65 117 L64 128 L76 122 L124 122 L136 128 L135 117 L141 124 C149 112, 152 92, 148 72 C145 44, 126 26, 100 26 C74 26, 55 44, 52 72 Z"
                  fill={hairDark}
                />
                {/* Outer dynamic side spikes */}
                <path d="M55 76 L45 86 L57 90 Z" fill={hairDark} />
                <path d="M145 76 L155 86 L143 90 Z" fill={hairDark} />
              </g>
            ) : (
              <g>
                {/* Flowing multi-layered anime bob / shoulder-length back hair */}
                <path
                  d="M52 66 C43 94, 44 128, 56 150 C63 155, 70 154, 74 148 L126 148 C130 154, 137 155, 144 150 C156 128, 157 94, 148 66 C144 38, 125 24, 100 24 C75 24, 56 38, 52 66 Z"
                  fill={hairDark}
                />
                {/* Soft outward layered tips */}
                <path d="M51 124 C45 134, 46 144, 55 150 C52 140, 53 132, 57 125 Z" fill={hairMain} />
                <path d="M149 124 C155 134, 154 144, 145 150 C148 140, 147 132, 143 125 Z" fill={hairMain} />
              </g>
            )}

            {/* Shoulders / Hoodie or Cardigan */}
            <path
              d="M44 185 C48 150, 68 139, 100 139 C132 139, 152 150, 156 185 Z"
              fill={outfitColor}
            />
            {/* Lapel / Jacket depth shading */}
            <path d="M80 139 L94 166 L85 170 L72 144 Z" fill={outfitDark} opacity="0.55" />
            <path d="M120 139 L106 166 L115 170 L128 144 Z" fill={outfitDark} opacity="0.55" />

            {/* Crisp White Shirt Collar */}
            <path d="M84 139 L100 158 L116 139 Z" fill="#ffffff" />
            <path d="M84 139 L93 152 L100 146 L107 152 L116 139" fill="none" stroke="#e2e8f0" strokeWidth="1" />

            {/* Tie / Ribbon */}
            {isMale ? (
              <path d="M96.5 147 L103.5 147 L105.5 168 L100 175 L94.5 168 Z" fill={accentColor} />
            ) : (
              <g>
                <path d="M100 151 L90 145 L92 157 Z" fill={accentColor} />
                <path d="M100 151 L110 145 L108 157 Z" fill={accentColor} />
                <circle cx="100" cy="151" r="2.8" fill="#be185d" />
              </g>
            )}

            {/* Neck */}
            <rect x="92" y="121" width="16" height="21" rx="6" fill={skinFill} />
            <path d="M92 126 Q100 134 108 126 L108 121 L92 121 Z" fill={skinShadow} opacity="0.72" />

            {/* Ears */}
            <ellipse cx="63" cy="96" rx="5.5" ry="8.5" fill={skinFill} stroke={skinStroke} strokeWidth="0.9" />
            <ellipse cx="137" cy="96" rx="5.5" ry="8.5" fill={skinFill} stroke={skinStroke} strokeWidth="0.9" />

            {/* Anime Face Shape (refined jawline & chin) */}
            <path
              d="M65 74 C65 52, 135 52, 135 74 C135 103, 121 125, 100 128 C79 125, 65 103, 65 74 Z"
              fill={skinFill}
              stroke={skinStroke}
              strokeWidth="1.15"
            />

            {/* Soft hair shadow cast onto forehead */}
            <path
              d="M68 72 Q86 80 100 76 Q116 80 132 72 L132 63 L68 63 Z"
              fill={skinShadow}
              opacity="0.45"
            />

            {/* Soft anime blush */}
            <ellipse
              cx="77"
              cy="104"
              rx="6.2"
              ry="2.6"
              fill="#fb7185"
              opacity={isEncouraging ? 0.34 : 0.16}
            />
            <ellipse
              cx="123"
              cy="104"
              rx="6.2"
              ry="2.6"
              fill="#fb7185"
              opacity={isEncouraging ? 0.34 : 0.16}
            />

            {/* Eyebrows */}
            {isThinking ? (
              <>
                <path d="M74 80 Q83 76 91 80" stroke={hairDark} strokeWidth="2.1" fill="none" strokeLinecap="round" />
                <path d="M109 77 Q117 75 126 79" stroke={hairDark} strokeWidth="2.1" fill="none" strokeLinecap="round" />
              </>
            ) : isGlassesPush ? (
              <>
                <path d="M74 79 L91 82" stroke={hairDark} strokeWidth="2.2" fill="none" strokeLinecap="round" />
                <path d="M126 79 L109 82" stroke={hairDark} strokeWidth="2.2" fill="none" strokeLinecap="round" />
              </>
            ) : (
              <>
                <path d="M75 79 Q83 75 91 78" stroke={hairDark} strokeWidth="2" fill="none" strokeLinecap="round" />
                <path d="M109 78 Q117 75 125 79" stroke={hairDark} strokeWidth="2" fill="none" strokeLinecap="round" />
              </>
            )}

            {/* Expressive Anime Eyes */}
            <g className="teacher-blink">
              {isEncouraging ? (
                <>
                  <path d="M75 93 Q83 85 91 93" stroke="#14171f" strokeWidth="2.6" fill="none" strokeLinecap="round" />
                  <path d="M109 93 Q117 85 125 93" stroke="#14171f" strokeWidth="2.6" fill="none" strokeLinecap="round" />
                </>
              ) : (
                <>
                  {/* Left Eye */}
                  <ellipse cx="83" cy="93" rx="7.2" ry="8.2" fill="#ffffff" />
                  <ellipse cx={isThinking ? 85 : 83} cy={isThinking ? 91 : 93} rx="5" ry="6.2" fill={eyeColor} />
                  <circle cx={isThinking ? 85 : 83} cy={isThinking ? 91 : 93.5} r="2.4" fill="#0f172a" />
                  <circle cx="80.5" cy="89.5" r="2" fill="#ffffff" />
                  <circle cx="85.5" cy="95.5" r="1" fill="#ffffff" />
                  <path d="M74 88 Q83 83 92 88" stroke="#14171f" strokeWidth="2.5" fill="none" strokeLinecap="round" />

                  {/* Right Eye */}
                  <ellipse cx="117" cy="93" rx="7.2" ry="8.2" fill="#ffffff" />
                  <ellipse cx={isThinking ? 119 : 117} cy={isThinking ? 91 : 93} rx="5" ry="6.2" fill={eyeColor} />
                  <circle cx={isThinking ? 119 : 117} cy={isThinking ? 91 : 93.5} r="2.4" fill="#0f172a" />
                  <circle cx="114.5" cy="89.5" r="2" fill="#ffffff" />
                  <circle cx="119.5" cy="95.5" r="1" fill="#ffffff" />
                  <path d="M108 88 Q117 83 126 88" stroke="#14171f" strokeWidth="2.5" fill="none" strokeLinecap="round" />
                </>
              )}
            </g>

            {/* Small anime nose */}
            <path d="M100 99 L98.8 103.5 L101 104" stroke={skinStroke} strokeWidth="1.2" fill="none" strokeLinecap="round" />

            {/* Mouth (animates smoothly while speaking) */}
            {isSpeaking ? (
              <ellipse cx="100" cy="113" rx="5.6" ry="4" fill="#be123c" className="teacher-speak-mouth" />
            ) : isEncouraging ? (
              <path d="M91.5 111 Q100 119.5 108.5 111 Z" fill="#e11d48" stroke="#9f1239" strokeWidth="1.1" />
            ) : isExplaining ? (
              <ellipse cx="100" cy="113" rx="5" ry="3.3" fill="#be123c" className="teacher-speak-mouth" />
            ) : isThinking ? (
              <path d="M95.5 113 Q100 111.2 104.5 114" stroke="#9a6b52" strokeWidth="1.7" fill="none" strokeLinecap="round" />
            ) : isGlassesPush ? (
              <path d="M93.5 113 Q101 115.8 107.5 111" stroke="#9a6b52" strokeWidth="1.7" fill="none" strokeLinecap="round" />
            ) : (
              <path d="M93.5 112 Q100 116.8 106.5 112" stroke="#9a6b52" strokeWidth="1.7" fill="none" strokeLinecap="round" />
            )}

            {/* Glasses (Rectangular for Kenji, Round for Aoi) */}
            {isMale ? (
              <g>
                <rect x="69.5" y="84" width="26.5" height="17.5" rx="3.8" fill="#ffffff" fillOpacity="0.2" stroke="#1e293b" strokeWidth="2.1" />
                <rect x="104" y="84" width="26.5" height="17.5" rx="3.8" fill="#ffffff" fillOpacity="0.2" stroke="#1e293b" strokeWidth="2.1" />
                <line x1="96" y1="92" x2="104" y2="92" stroke="#1e293b" strokeWidth="2.1" />
                <line x1="65" y1="91" x2="69.5" y2="91" stroke="#1e293b" strokeWidth="1.8" />
                <line x1="130.5" y1="91" x2="135" y2="91" stroke="#1e293b" strokeWidth="1.8" />
              </g>
            ) : (
              <g>
                <circle cx="83" cy="93" r="13.2" fill="#ffffff" fillOpacity="0.2" stroke="#3b1d2e" strokeWidth="2" />
                <circle cx="117" cy="93" r="13.2" fill="#ffffff" fillOpacity="0.2" stroke="#3b1d2e" strokeWidth="2" />
                <path d="M96.2 92 Q100 89.5 103.8 92" stroke="#3b1d2e" strokeWidth="1.9" fill="none" />
              </g>
            )}

            {/* Anime Glasses Glint Flash on focused_glasses */}
            {isGlassesPush && (
              <g className="anime-glasses-glint">
                <polygon points="73,85 84,85 77,100 69,100" fill={`url(#glint-${persona})`} />
                <polygon points="108,85 119,85 112,100 104,100" fill={`url(#glint-${persona})`} />
              </g>
            )}

            {/* LAYER 2: Multi-Layered Anime Crown, Side Locks & Angled Fringe */}
            {isMale ? (
              <g>
                {/* Crown volume dome */}
                <path
                  d="M55 82 C52 46, 72 26, 100 26 C128 26, 148 46, 145 82 C141 64, 128 50, 100 49 C72 50, 59 64, 55 82 Z"
                  fill={`url(#hair-grad-${persona})`}
                />

                {/* Side locks framing temples & cheeks */}
                <path d="M58 68 C56 84, 59 100, 67 112 C64 98, 64 84, 67 72 Z" fill={hairMain} />
                <path d="M142 68 C144 84, 141 100, 133 112 C136 98, 136 84, 133 72 Z" fill={hairMain} />

                {/* Under-layer shadow fringe strands */}
                <path d="M68 50 C66 64, 69 73, 76 79 C75 68, 76 58, 80 51 Z" fill={hairDark} />
                <path d="M114 48 C119 60, 122 70, 129 79 C128 67, 126 57, 121 49 Z" fill={hairDark} />

                {/* Front layered angled bangs (6 distinct curved strands parting slightly right) */}
                <path d="M61 65 C62 51, 72 43, 83 45 C76 55, 73 68, 72 80 C66 74, 62 69, 61 65 Z" fill={hairMain} />
                <path d="M77 44 C84 42, 92 43, 96 47 C90 58, 86 70, 82 81 C78 69, 77 56, 77 44 Z" fill={hairMid} />
                <path d="M91 44 C98 43, 106 44, 110 49 C104 59, 98 70, 93 80 C91 68, 90 56, 91 44 Z" fill={hairMain} />
                <path d="M106 45 C114 44, 123 47, 127 54 C119 62, 114 70, 108 79 C107 67, 106 55, 106 45 Z" fill={hairMid} />
                <path d="M121 48 C131 50, 138 58, 141 72 C134 65, 129 61, 122 74 C122 63, 122 54, 121 48 Z" fill={hairMain} />

                {/* Dynamic Ahoge (fine curved crown tuft) */}
                <path d="M97 29 Q104 14 119 20 Q109 21 103 31 Z" fill={hairMain} />
                <path d="M89 30 Q84 21 76 23 Q83 25 86 32 Z" fill={hairDark} />

                {/* Soft anime hair highlight ribbon & specular strands */}
                <path
                  d="M72 47 Q86 41 101 44 Q115 41 128 48"
                  stroke={hairSheen}
                  strokeWidth="3.2"
                  fill="none"
                  strokeLinecap="round"
                  opacity="0.62"
                />
                <path
                  d="M78 52 Q85 49 91 52 M107 51 Q114 48 121 52"
                  stroke="#93b4f5"
                  strokeWidth="1.3"
                  fill="none"
                  strokeLinecap="round"
                  opacity="0.55"
                />
              </g>
            ) : (
              <g>
                {/* Crown volume dome */}
                <path
                  d="M52 84 C50 44, 72 24, 100 24 C128 24, 150 44, 148 84 C143 62, 128 48, 100 47 C72 48, 57 62, 52 84 Z"
                  fill={`url(#hair-grad-${persona})`}
                />

                {/* Long graceful face-framing side locks */}
                <path
                  d="M57 66 C52 92, 54 118, 66 142 C68 134, 65 112, 66 86 C66 76, 66 70, 68 65 Z"
                  fill={hairMain}
                />
                <path
                  d="M143 66 C148 92, 146 118, 134 142 C132 134, 135 112, 134 86 C134 76, 134 70, 132 65 Z"
                  fill={hairMain}
                />
                {/* Delicate inner cheek wisps */}
                <path d="M64 74 C62 92, 65 108, 72 120 C69 106, 68 92, 69 78 Z" fill={hairMid} opacity="0.85" />
                <path d="M136 74 C138 92, 135 108, 128 120 C131 106, 132 92, 131 78 Z" fill={hairMid} opacity="0.85" />

                {/* Layered swept bangs (5 tapered curved strands with natural brow peek) */}
                <path d="M61 66 C63 50, 72 42, 83 44 C76 54, 73 66, 71 78 C66 72, 62 69, 61 66 Z" fill={hairMain} />
                <path d="M77 44 C84 42, 92 43, 96 47 C90 57, 86 68, 83 79 C79 67, 78 55, 77 44 Z" fill={hairMid} />
                <path d="M93 43 C100 42, 108 44, 111 49 C106 58, 102 68, 97 79 C95 67, 94 55, 93 43 Z" fill={hairMain} />
                <path d="M108 44 C116 44, 124 48, 128 55 C120 62, 116 70, 112 78 C110 66, 109 54, 108 44 Z" fill={hairMid} />
                <path d="M122 48 C132 51, 138 60, 141 74 C134 66, 129 62, 124 75 C123 64, 123 55, 122 48 Z" fill={hairMain} />

                {/* Glossy dual-band anime halo hair sheen */}
                <path
                  d="M69 47 Q84 39 100 43 Q116 39 131 47"
                  stroke={hairSheen}
                  strokeWidth="3.5"
                  fill="none"
                  strokeLinecap="round"
                  opacity="0.72"
                />
                <path
                  d="M76 51 Q84 48 92 51 M108 51 Q116 48 124 51"
                  stroke="#d8b4fe"
                  strokeWidth="1.4"
                  fill="none"
                  strokeLinecap="round"
                  opacity="0.7"
                />

                {/* Sleek Double-Bar Anime Hairpin */}
                <g transform="rotate(18 125 54)">
                  <rect x="119" y="51" width="15" height="3.2" rx="1.6" fill={accentColor} />
                  <rect x="121" y="55.5" width="13" height="2.4" rx="1.2" fill="#fbcfe8" />
                </g>
              </g>
            )}

            {/* LAYER 3: Clean, Proportioned Anime Hands & Gestures (No Chunky Mittens) */}

            {/* 1. Focused Glasses Push-Up: Slender forearm + index/middle fingers touching frame */}
            {isGlassesPush && (
              <g className="teacher-point">
                {/* Sleeve cuff & slender forearm */}
                <path
                  d="M150 166 L142 132 L133 135 L139 169 Z"
                  fill={outfitColor}
                  stroke={outfitDark}
                  strokeWidth="1"
                />
                <path
                  d="M141 134 L136 112 L129 114 L133 136 Z"
                  fill={skinFill}
                  stroke={skinStroke}
                  strokeWidth="1"
                />
                {/* Sculpted anime palm + curled ring/pinky + extended index/middle fingers pushing glasses */}
                <path
                  d="M136 114 C139 108, 138 102, 134 98 L128 89 C127 87.5, 124.5 88.5, 125.5 90.5 L129 97 L124.5 91.5 C123.5 90, 121.5 91, 122.5 93 L127 101 C125 103, 125 107, 127 110 C128.5 112.5, 131 114.5, 136 114 Z"
                  fill={skinFill}
                  stroke={skinStroke}
                  strokeWidth="1.1"
                  strokeLinejoin="round"
                />
                {/* Curled lower finger lines & tucked thumb */}
                <path d="M128 103 Q131 104 133 102" stroke={skinStroke} strokeWidth="0.95" fill="none" strokeLinecap="round" />
                <path d="M129 107 Q132 108 134 106" stroke={skinStroke} strokeWidth="0.95" fill="none" strokeLinecap="round" />
              </g>
            )}

            {/* 2. Explaining: Slender anime hand holding a slim stylus pointer */}
            {isExplaining && (
              <g className="teacher-wave">
                {/* Slim stylus / teaching pen */}
                <line x1="56" y1="125" x2="36" y2="96" stroke="#d97706" strokeWidth="2.8" strokeLinecap="round" />
                <line x1="39" y1="100.5" x2="34.5" y2="94" stroke="#1e293b" strokeWidth="1.6" strokeLinecap="round" />
                {/* Sleeve cuff & slender forearm */}
                <path d="M46 168 L52 140 L60 142 L55 170 Z" fill={outfitColor} stroke={outfitDark} strokeWidth="1" />
                <path d="M53 141 L55 127 L61 128 L59 142 Z" fill={skinFill} stroke={skinStroke} strokeWidth="1" />
                {/* Sculpted palm with pinched index+thumb gripping stylus & curved fingers */}
                <path
                  d="M54 128 C51 124, 51 119, 54 115 L59 112 C61 111.2, 62.5 113, 60.8 114.6 L57.5 117.2 L62.5 116.5 C64.2 116.3, 64.6 118.4, 62.8 119.2 L59 120.5 L62.5 121.5 C63.8 122, 63.5 124, 61.5 124.5 L58.5 125.5 C58 127.5, 56 129, 54 128 Z"
                  fill={skinFill}
                  stroke={skinStroke}
                  strokeWidth="1.05"
                  strokeLinejoin="round"
                />
                {/* Thumb crossing cleanly over stylus */}
                <path
                  d="M52.5 121.5 Q56 119 59 121.5"
                  stroke={skinStroke}
                  strokeWidth="1.05"
                  fill="none"
                  strokeLinecap="round"
                />
              </g>
            )}

            {/* 3. Thinking: Slender anime hand poised thoughtfully under the chin */}
            {isThinking && (
              <g>
                {/* Forearm & cuff */}
                <path d="M144 169 L126 144 L119 148 L135 173 Z" fill={outfitColor} stroke={outfitDark} strokeWidth="1" />
                <path d="M124 146 L115 133 L109 136 L119 149 Z" fill={skinFill} stroke={skinStroke} strokeWidth="1" />
                {/* Delicate chin-resting hand (extended index finger along chin + softly folded fingers) */}
                <path
                  d="M115 135 C117 130, 116 125, 112 122 L104 120.5 C102.2 120.3, 102 122.6, 103.8 123.3 L109.5 124.8 L105.5 126.2 C104.2 126.8, 104.5 128.8, 106.2 129 L110.5 129.5 L107.8 131.2 C106.8 132, 107.5 133.8, 109.2 134 C111.5 135.5, 113.8 136, 115 135 Z"
                  fill={skinFill}
                  stroke={skinStroke}
                  strokeWidth="1.05"
                  strokeLinejoin="round"
                />
              </g>
            )}

            {/* 4. Encouraging: Crisp anime thumbs-up gesture */}
            {isEncouraging && (
              <g className="teacher-wave">
                {/* Forearm & cuff */}
                <path d="M44 168 L49 142 L57 144 L53 170 Z" fill={outfitColor} stroke={outfitDark} strokeWidth="1" />
                <path d="M50 143 L52 131 L58 132 L56 144 Z" fill={skinFill} stroke={skinStroke} strokeWidth="1" />
                {/* Sculpted thumbs-up fist with upright thumb & 3 neat knuckle curves */}
                <path
                  d="M50 132 C49 127, 50 123, 53 121 L54 113.5 C54.2 111.5, 57.2 111.5, 57.2 113.8 L57 120.5 L61.5 121 C63.2 121.3, 63.4 123.6, 61.5 124.2 L62.2 126.5 C63 127.6, 62.2 129.2, 60.6 129.4 L60.2 131.5 C59.8 133, 57.8 133.8, 55 133.8 C52.5 133.8, 50.6 133.2, 50 132 Z"
                  fill={skinFill}
                  stroke={skinStroke}
                  strokeWidth="1.05"
                  strokeLinejoin="round"
                />
                <path d="M56.5 124.2 L61 124.2 M56.5 127.2 L60.8 127.2 M56.5 130 L59.8 130" stroke={skinStroke} strokeWidth="0.9" strokeLinecap="round" />
              </g>
            )}

            {/* 5. Checking Understanding: Gentle open-palm anime question gesture */}
            {isChecking && (
              <g className="teacher-wave">
                {/* Forearm & cuff */}
                <path d="M152 169 L147 143 L139 145 L143 171 Z" fill={outfitColor} stroke={outfitDark} strokeWidth="1" />
                <path d="M146 144 L144 132 L138 133 L140 145 Z" fill={skinFill} stroke={skinStroke} strokeWidth="1" />
                {/* Graceful open anime hand with slender separated fingers */}
                <path
                  d="M144 133 C147 129, 148 124, 146.5 120 L147.8 113.5 C148 112, 146 111.5, 145.4 113 L143.6 118.5 L143.8 111.5 C143.8 109.8, 141.6 109.8, 141.4 111.5 L140.8 118.2 L139.6 112.5 C139.2 110.8, 137.1 111.2, 137.4 113 L138.4 119.5 L135.2 116.5 C133.8 115.4, 132.4 117, 133.6 118.5 L137.5 124.5 C137.2 128.5, 139.2 132.8, 144 133 Z"
                  fill={skinFill}
                  stroke={skinStroke}
                  strokeWidth="1.05"
                  strokeLinejoin="round"
                />
                <path d="M139.5 125 Q142.2 124 144 126" stroke={skinStroke} strokeWidth="0.85" fill="none" strokeLinecap="round" opacity="0.7" />
              </g>
            )}
          </g>
        </svg>
      </div>

      {/* Caption & Interactive Expression Preview Pills */}
      <p className="mt-2 text-center text-[11px] font-medium text-[#525866]">{meta.caption}</p>

      {onPreviewExpression && (
        <div className="mt-2 flex flex-wrap justify-center gap-1">
          {(Object.keys(EXPRESSION_META) as AnimeNerdExpression[]).map((expr) => (
            <button
              key={expr}
              type="button"
              onClick={() => onPreviewExpression(expr)}
              className={`rounded-md px-1.5 py-0.5 text-[9px] font-semibold transition ${
                effectiveExpr === expr
                  ? "bg-[#14171f] text-white"
                  : "bg-[#f2efe9] text-[#525866] hover:bg-[#e5e0d8]"
              }`}
            >
              {EXPRESSION_META[expr].label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
