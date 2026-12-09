"use client";

import React from "react";
import { Maximize2, Minimize2, Volume2, VolumeX } from "lucide-react";
import { getCourseTeacherPersona } from "@/lib/course-personas";
import type { TutorExpression } from "@/lib/types";

interface CartoonTeacherAvatarProps {
  expression: TutorExpression;
  gesture?: string;
  isSpeaking: boolean;
  ttsEnabled: boolean;
  compact: boolean;
  courseCode: string;
  onSelectExpression: (expr: TutorExpression) => void;
  onToggleTts: () => void;
  onToggleCompact: () => void;
}

const EXPRESSION_META: Record<
  TutorExpression,
  { label: string; caption: string; badgeCls: string }
> = {
  idle: {
    label: "Idle",
    caption: "Attentive & ready for your question",
    badgeCls: "bg-slate-100 text-slate-700 border-slate-200",
  },
  thinking: {
    label: "Thinking",
    caption: "Reasoning with Gemini 4 Hydrogen...",
    badgeCls: "bg-indigo-100 text-indigo-800 border-indigo-200",
  },
  explaining: {
    label: "Explaining",
    caption: "Walking through concepts from your slides",
    badgeCls: "bg-sky-100 text-sky-900 border-sky-200",
  },
  pointing_rule: {
    label: "Glasses Push / Key Rule",
    caption: "Highlighting a key formula or exam trap!",
    badgeCls: "bg-amber-100 text-amber-900 border-amber-200",
  },
  encouraging: {
    label: "Encouraging",
    caption: "Great progress — keep going!",
    badgeCls: "bg-emerald-100 text-emerald-900 border-emerald-200",
  },
  quiz_mode: {
    label: "Checking In",
    caption: "Checkpoint! Let's verify your intuition",
    badgeCls: "bg-rose-100 text-rose-900 border-rose-200",
  },
};

export function CartoonTeacherAvatar({
  expression,
  gesture,
  isSpeaking,
  ttsEnabled,
  compact,
  courseCode,
  onSelectExpression,
  onToggleTts,
  onToggleCompact,
}: CartoonTeacherAvatarProps) {
  const persona = getCourseTeacherPersona(courseCode);
  const { palette } = persona;
  const meta = EXPRESSION_META[expression] || EXPRESSION_META.idle;
  const uid = courseCode.replace(/[^a-zA-Z0-9]/g, "") || "cse";

  const isGlassesPush = expression === "pointing_rule";
  const isThinking = expression === "thinking";
  const isEncouraging = expression === "encouraging";
  const isChecking = expression === "quiz_mode";
  const isExplaining = expression === "explaining";
  const isFemale = persona.gender === "female";

  const skinFill = "#ffe8d6";
  const skinShadow = "#f2c8a8";
  const skinStroke = "#cf9b78";

  return (
    <div className="rounded-2xl border border-[#e5e0d8] bg-gradient-to-b from-[#faf9f6] to-white p-3.5 shadow-xs">
      {/* Top Row: Unique Course Persona + Expression Badge + Controls */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-xs font-extrabold text-[#14171f]">
              {persona.name}
            </span>
            <span
              className="rounded px-1.5 py-0.5 font-mono text-[9px] font-bold text-white"
              style={{ backgroundColor: palette.accentColor }}
            >
              {persona.emblemText}
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${meta.badgeCls}`}
            >
              {meta.label}
            </span>
          </div>
          <p className="truncate text-[10px] text-[#525866]">
            {persona.roleTitle} · {persona.voice.voiceLabel}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onToggleTts}
            title={ttsEnabled ? "Auto-play voice replies ON" : "Auto-play voice replies OFF"}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition ${
              ttsEnabled
                ? "border-[#9b1c24] bg-[#9b1c24]/10 text-[#9b1c24]"
                : "border-[#dcd6cc] bg-white text-[#525866]"
            }`}
          >
            {ttsEnabled ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
            <span className="hidden sm:inline">{ttsEnabled ? "Auto" : "Voice"}</span>
          </button>

          <button
            type="button"
            onClick={onToggleCompact}
            title={compact ? "Expand teacher avatar" : "Collapse to mini-avatar"}
            className="rounded-lg border border-[#dcd6cc] bg-white p-1 text-[#525866] hover:bg-[#f2efe9]"
          >
            {compact ? <Maximize2 className="h-3 w-3" /> : <Minimize2 className="h-3 w-3" />}
          </button>
        </div>
      </div>

      {compact ? (
        <div className="mt-2.5 flex items-center gap-3">
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 font-mono text-xs font-extrabold text-white shadow-xs"
            style={{
              backgroundColor: palette.hairMain,
              borderColor: palette.accentColor,
            }}
          >
            {persona.emblemText}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#14171f]">
              {persona.name} ({courseCode})
            </p>
            <p className="truncate text-[11px] text-[#525866]">{meta.caption}</p>
          </div>
        </div>
      ) : (
        <>
          {/* Multi-Layered Anime Cartoon Teacher SVG */}
          <div className="relative mt-2.5 flex h-44 w-full items-center justify-center overflow-hidden rounded-xl border border-[#efeae2]">
            <svg
              viewBox="0 0 210 188"
              className="h-full w-full"
              role="img"
              aria-label={`${persona.name} — ${courseCode} cartoon teacher`}
            >
              <defs>
                <linearGradient id={`tbg-${uid}`} x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor={palette.bgFrom} />
                  <stop offset="100%" stopColor={palette.bgTo} />
                </linearGradient>
                <linearGradient id={`thair-${uid}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={palette.hairMid} />
                  <stop offset="55%" stopColor={palette.hairMain} />
                  <stop offset="100%" stopColor={palette.hairDark} />
                </linearGradient>
                <linearGradient id={`tglint-${uid}`} x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
                  <stop offset="50%" stopColor="#ffffff" stopOpacity="0.95" />
                  <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                </linearGradient>
              </defs>

              <rect x="0" y="0" width="210" height="188" fill={`url(#tbg-${uid})`} />

              {/* Course Emblem Pill in Top-Left Corner */}
              <g>
                <rect
                  x="10"
                  y="10"
                  width="46"
                  height="20"
                  rx="7"
                  fill="#ffffff"
                  fillOpacity="0.92"
                  stroke="#e5e0d8"
                />
                <text
                  x="33"
                  y="23.5"
                  textAnchor="middle"
                  fontSize="9.5"
                  fontWeight="800"
                  fontFamily="monospace"
                  fill={palette.accentColor}
                >
                  {persona.emblemText}
                </text>
              </g>

              {/* Floating Mood Cues */}
              {isThinking && (
                <g className="thought-float">
                  <circle cx="170" cy="48" r="3" fill="#6366f1" opacity="0.55" />
                  <circle cx="178" cy="38" r="4.5" fill="#6366f1" opacity="0.72" />
                  <text x="174" y="28" fontSize="13" fontWeight="bold" fill="#4f46e5">
                    ?
                  </text>
                </g>
              )}
              {isEncouraging && (
                <g className="thought-float">
                  <path
                    d="M174 25 L177 32 L184 35 L177 38 L174 45 L171 38 L164 35 L171 32 Z"
                    fill="#10b981"
                  />
                  <path
                    d="M36 44 L38 49 L43 51 L38 53 L36 58 L34 53 L29 51 L34 49 Z"
                    fill="#f59e0b"
                  />
                </g>
              )}
              {isChecking && (
                <g className="thought-float">
                  <rect
                    x="156"
                    y="16"
                    width="44"
                    height="21"
                    rx="10.5"
                    fill="#fff1f2"
                    stroke="#fda4af"
                  />
                  <text x="178" y="30" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#be123c">
                    Clear?
                  </text>
                </g>
              )}
              {isGlassesPush && (
                <g className="thought-float">
                  <path
                    d="M174 23 L177 31 L185 34 L177 37 L174 45 L171 37 L163 34 L171 31 Z"
                    fill="#f59e0b"
                  />
                </g>
              )}

              {/* Character Body Wrapper */}
              <g
                transform="translate(5, 2)"
                className={isChecking || isEncouraging ? "teacher-nod" : "teacher-breathe"}
              >
                {/* LAYER 1: Back Hair Silhouette */}
                {isFemale ? (
                  <g>
                    {persona.hairStyle === "wavy_long" ? (
                      <path
                        d="M50 66 C40 98, 42 136, 52 164 C60 168, 68 164, 72 152 L128 152 C132 164, 140 168, 148 164 C158 136, 160 98, 150 66 C146 38, 126 24, 100 24 C74 24, 54 38, 50 66 Z"
                        fill={palette.hairDark}
                      />
                    ) : (
                      <path
                        d="M52 66 C43 94, 44 128, 56 150 C63 155, 70 154, 74 148 L126 148 C130 154, 137 155, 144 150 C156 128, 157 94, 148 66 C144 38, 125 24, 100 24 C75 24, 56 38, 52 66 Z"
                        fill={palette.hairDark}
                      />
                    )}
                    <path
                      d="M51 124 C45 134, 46 144, 55 150 C52 140, 53 132, 57 125 Z"
                      fill={palette.hairMain}
                    />
                    <path
                      d="M149 124 C155 134, 154 144, 145 150 C148 140, 147 132, 143 125 Z"
                      fill={palette.hairMain}
                    />
                  </g>
                ) : (
                  <g>
                    <path
                      d="M52 72 C48 92, 51 112, 59 124 L65 117 L64 128 L76 122 L124 122 L136 128 L135 117 L141 124 C149 112, 152 92, 148 72 C145 44, 126 26, 100 26 C74 26, 55 44, 52 72 Z"
                      fill={palette.hairDark}
                    />
                    {persona.hairStyle === "spiky" && (
                      <>
                        <path d="M55 76 L45 86 L57 90 Z" fill={palette.hairDark} />
                        <path d="M145 76 L155 86 L143 90 Z" fill={palette.hairDark} />
                      </>
                    )}
                  </g>
                )}

                {/* Outfit & Course-Specific Accessories */}
                <path
                  d="M44 185 C48 150, 68 139, 100 139 C132 139, 152 150, 156 185 Z"
                  fill={palette.outfitColor}
                  stroke={palette.outfitDark}
                  strokeWidth="1"
                />
                <path d="M80 139 L94 166 L85 170 L72 144 Z" fill={palette.outfitDark} opacity="0.5" />
                <path d="M120 139 L106 166 L115 170 L128 144 Z" fill={palette.outfitDark} opacity="0.5" />

                {/* Inner Shirt Collar */}
                <path
                  d="M84 139 L100 158 L116 139 Z"
                  fill={persona.accessory === "lab_coat" || persona.accessory === "goggles_band" ? palette.accentColor : "#ffffff"}
                />

                {/* Distinct Course Accessory Details */}
                {persona.accessory === "tie" && (
                  <path d="M96.5 147 L103.5 147 L105.5 168 L100 175 L94.5 168 Z" fill={palette.accentColor} />
                )}
                {persona.accessory === "bowtie" && (
                  <g>
                    <path d="M100 150 L90 144 L91 156 Z" fill={palette.accentColor} />
                    <path d="M100 150 L110 144 L109 156 Z" fill={palette.accentColor} />
                    <circle cx="100" cy="150" r="2.8" fill="#1e1b4b" />
                  </g>
                )}
                {persona.accessory === "lanyard" && (
                  <g>
                    <path d="M85 140 L98 164 L102 164 L115 140" fill="none" stroke={palette.accentColor} strokeWidth="2.4" />
                    <rect x="93" y="164" width="14" height="10" rx="2" fill="#ffffff" stroke={palette.accentColor} strokeWidth="1.2" />
                  </g>
                )}
                {persona.accessory === "headphones" && (
                  <g>
                    <path d="M77 146 Q100 162 123 146" fill="none" stroke="#1e293b" strokeWidth="3.2" strokeLinecap="round" />
                    <rect x="72" y="142" width="7" height="12" rx="3" fill={palette.accentColor} stroke="#1e293b" strokeWidth="1" />
                    <rect x="121" y="142" width="7" height="12" rx="3" fill={palette.accentColor} stroke="#1e293b" strokeWidth="1" />
                  </g>
                )}
                {persona.accessory === "gear_pin" && (
                  <circle cx="122" cy="159" r="5" fill={palette.accentColor} stroke="#ffffff" strokeWidth="1.2" />
                )}

                {/* Neck */}
                <rect x="92" y="121" width="16" height="21" rx="6" fill={skinFill} />
                <path d="M92 126 Q100 134 108 126 L108 121 L92 121 Z" fill={skinShadow} opacity="0.72" />

                {/* Ears */}
                <ellipse cx="63" cy="96" rx="5.5" ry="8.5" fill={skinFill} stroke={skinStroke} strokeWidth="0.9" />
                <ellipse cx="137" cy="96" rx="5.5" ry="8.5" fill={skinFill} stroke={skinStroke} strokeWidth="0.9" />

                {/* Drafting Pencil tucked behind ear for ME 174 */}
                {persona.accessory === "draft_pencil" && (
                  <line x1="134" y1="86" x2="152" y2="66" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" />
                )}

                {/* Anime Face Shape */}
                <path
                  d="M65 74 C65 52, 135 52, 135 74 C135 103, 121 125, 100 128 C79 125, 65 103, 65 74 Z"
                  fill={skinFill}
                  stroke={skinStroke}
                  strokeWidth="1.15"
                />
                <path d="M68 72 Q86 80 100 76 Q116 80 132 72 L132 63 L68 63 Z" fill={skinShadow} opacity="0.42" />

                {/* Blush */}
                <ellipse cx="77" cy="104" rx="6" ry="2.5" fill="#fb7185" opacity={isEncouraging ? 0.34 : 0.15} />
                <ellipse cx="123" cy="104" rx="6" ry="2.5" fill="#fb7185" opacity={isEncouraging ? 0.34 : 0.15} />

                {/* Eyebrows */}
                {isThinking ? (
                  <>
                    <path d="M74 80 Q83 76 91 80" stroke={palette.hairDark} strokeWidth="2.1" fill="none" strokeLinecap="round" />
                    <path d="M109 77 Q117 75 126 79" stroke={palette.hairDark} strokeWidth="2.1" fill="none" strokeLinecap="round" />
                  </>
                ) : isGlassesPush ? (
                  <>
                    <path d="M74 79 L91 82" stroke={palette.hairDark} strokeWidth="2.2" fill="none" strokeLinecap="round" />
                    <path d="M126 79 L109 82" stroke={palette.hairDark} strokeWidth="2.2" fill="none" strokeLinecap="round" />
                  </>
                ) : (
                  <>
                    <path d="M75 79 Q83 75 91 78" stroke={palette.hairDark} strokeWidth="2" fill="none" strokeLinecap="round" />
                    <path d="M109 78 Q117 75 125 79" stroke={palette.hairDark} strokeWidth="2" fill="none" strokeLinecap="round" />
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
                      <ellipse cx="83" cy="93" rx="7.2" ry="8.2" fill="#ffffff" />
                      <ellipse cx={isThinking ? 85 : 83} cy={isThinking ? 91 : 93} rx="5" ry="6.2" fill={palette.eyeColor} />
                      <circle cx={isThinking ? 85 : 83} cy={isThinking ? 91 : 93.5} r="2.4" fill="#0f172a" />
                      <circle cx="80.5" cy="89.5" r="2" fill="#ffffff" />
                      <circle cx="85.5" cy="95.5" r="1" fill="#ffffff" />
                      <path d="M74 88 Q83 83 92 88" stroke="#14171f" strokeWidth="2.5" fill="none" strokeLinecap="round" />

                      <ellipse cx="117" cy="93" rx="7.2" ry="8.2" fill="#ffffff" />
                      <ellipse cx={isThinking ? 119 : 117} cy={isThinking ? 91 : 93} rx="5" ry="6.2" fill={palette.eyeColor} />
                      <circle cx={isThinking ? 119 : 117} cy={isThinking ? 91 : 93.5} r="2.4" fill="#0f172a" />
                      <circle cx="114.5" cy="89.5" r="2" fill="#ffffff" />
                      <circle cx="119.5" cy="95.5" r="1" fill="#ffffff" />
                      <path d="M108 88 Q117 83 126 88" stroke="#14171f" strokeWidth="2.5" fill="none" strokeLinecap="round" />
                    </>
                  )}
                </g>

                {/* Nose */}
                <path d="M100 99 L98.8 103.5 L101 104" stroke={skinStroke} strokeWidth="1.2" fill="none" strokeLinecap="round" />

                {/* Mouth */}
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

                {/* Glasses / Lab Goggles Style per Course */}
                {persona.glassesStyle === "round" ? (
                  <g>
                    <circle cx="83" cy="93" r="13.2" fill="#ffffff" fillOpacity="0.2" stroke={palette.frameColor} strokeWidth="2" />
                    <circle cx="117" cy="93" r="13.2" fill="#ffffff" fillOpacity="0.2" stroke={palette.frameColor} strokeWidth="2" />
                    <path d="M96.2 92 Q100 89.5 103.8 92" stroke={palette.frameColor} strokeWidth="1.9" fill="none" />
                  </g>
                ) : persona.glassesStyle === "goggles" ? (
                  <g>
                    <rect x="67" y="82" width="29" height="20" rx="8" fill="#cffafe" fillOpacity="0.32" stroke={palette.frameColor} strokeWidth="2.4" />
                    <rect x="104" y="82" width="29" height="20" rx="8" fill="#cffafe" fillOpacity="0.32" stroke={palette.frameColor} strokeWidth="2.4" />
                    <line x1="96" y1="92" x2="104" y2="92" stroke={palette.frameColor} strokeWidth="2.6" />
                  </g>
                ) : persona.glassesStyle === "half_rim" ? (
                  <g>
                    <path d="M70 85 H96 V99" fill="none" stroke={palette.frameColor} strokeWidth="2.2" strokeLinecap="round" />
                    <path d="M130 85 H104 V99" fill="none" stroke={palette.frameColor} strokeWidth="2.2" strokeLinecap="round" />
                    <line x1="96" y1="88" x2="104" y2="88" stroke={palette.frameColor} strokeWidth="2" />
                  </g>
                ) : (
                  <g>
                    <rect x="69.5" y="84" width="26.5" height="17.5" rx={persona.glassesStyle === "square" ? "2.5" : "4"} fill="#ffffff" fillOpacity="0.2" stroke={palette.frameColor} strokeWidth="2.1" />
                    <rect x="104" y="84" width="26.5" height="17.5" rx={persona.glassesStyle === "square" ? "2.5" : "4"} fill="#ffffff" fillOpacity="0.2" stroke={palette.frameColor} strokeWidth="2.1" />
                    <line x1="96" y1="92" x2="104" y2="92" stroke={palette.frameColor} strokeWidth="2.1" />
                  </g>
                )}

                {isGlassesPush && (
                  <g className="anime-glasses-glint">
                    <polygon points="73,85 84,85 77,100 69,100" fill={`url(#tglint-${uid})`} />
                    <polygon points="108,85 119,85 112,100 104,100" fill={`url(#tglint-${uid})`} />
                  </g>
                )}

                {/* LAYER 2: Multi-Layered Anime Crown, Side Locks & Angled Fringe */}
                <g>
                  <path
                    d="M53 84 C51 45, 72 25, 100 25 C128 25, 149 45, 147 84 C142 63, 128 49, 100 48 C72 49, 58 63, 53 84 Z"
                    fill={`url(#thair-${uid})`}
                  />

                  {/* Face-Framing Side Locks */}
                  {isFemale ? (
                    <>
                      <path d="M57 66 C52 92, 54 118, 66 142 C68 134, 65 112, 66 86 Z" fill={palette.hairMain} />
                      <path d="M143 66 C148 92, 146 118, 134 142 C132 134, 135 112, 134 86 Z" fill={palette.hairMain} />
                    </>
                  ) : (
                    <>
                      <path d="M58 68 C56 84, 59 100, 67 112 C64 98, 64 84, 67 72 Z" fill={palette.hairMain} />
                      <path d="M142 68 C144 84, 141 100, 133 112 C136 98, 136 84, 133 72 Z" fill={palette.hairMain} />
                    </>
                  )}

                  {/* 5 Overlapping Angled Fringe Strands */}
                  <path d="M61 65 C62 51, 72 43, 83 45 C76 55, 73 68, 72 80 C66 74, 62 69, 61 65 Z" fill={palette.hairMain} />
                  <path d="M77 44 C84 42, 92 43, 96 47 C90 58, 86 70, 82 81 C78 69, 77 56, 77 44 Z" fill={palette.hairMid} />
                  <path d="M92 43 C99 42, 107 44, 110 49 C105 59, 99 70, 94 80 C92 68, 91 56, 92 43 Z" fill={palette.hairMain} />
                  <path d="M107 44 C115 44, 123 48, 127 55 C119 62, 115 70, 110 79 C108 67, 107 55, 107 44 Z" fill={palette.hairMid} />
                  <path d="M121 48 C131 50, 138 58, 141 72 C134 65, 129 61, 122 74 C122 63, 122 54, 121 48 Z" fill={palette.hairMain} />

                  {/* Spiky / Tousled Crown Tuft */}
                  {(persona.hairStyle === "spiky" || persona.hairStyle === "tousled") && (
                    <path d="M97 28 Q104 14 119 20 Q109 21 103 30 Z" fill={palette.hairMain} />
                  )}

                  {/* Glossy Anime Hair Sheen */}
                  <path
                    d="M70 47 Q85 40 100 44 Q115 40 130 47"
                    stroke={palette.hairSheen}
                    strokeWidth="3.3"
                    fill="none"
                    strokeLinecap="round"
                    opacity="0.68"
                  />

                  {/* Hairpin for Female Clip Personas */}
                  {persona.accessory === "clip" && (
                    <g transform="rotate(18 125 54)">
                      <rect x="119" y="51" width="15" height="3.2" rx="1.6" fill={palette.accentColor} />
                      <rect x="121" y="55.5" width="13" height="2.4" rx="1.2" fill="#fbcfe8" />
                    </g>
                  )}
                </g>

                {/* LAYER 3: Clean, Anatomically Proportioned Anime Hands */}
                {isGlassesPush && (
                  <g className="teacher-point">
                    <path d="M150 166 L142 132 L133 135 L139 169 Z" fill={palette.outfitColor} stroke={palette.outfitDark} strokeWidth="1" />
                    <path d="M141 134 L136 112 L129 114 L133 136 Z" fill={skinFill} stroke={skinStroke} strokeWidth="1" />
                    <path
                      d="M136 114 C139 108, 138 102, 134 98 L128 89 C127 87.5, 124.5 88.5, 125.5 90.5 L129 97 L124.5 91.5 C123.5 90, 121.5 91, 122.5 93 L127 101 C125 103, 125 107, 127 110 C128.5 112.5, 131 114.5, 136 114 Z"
                      fill={skinFill}
                      stroke={skinStroke}
                      strokeWidth="1.1"
                      strokeLinejoin="round"
                    />
                  </g>
                )}

                {isExplaining && (
                  <g className="teacher-wave">
                    <line x1="56" y1="125" x2="36" y2="96" stroke={palette.accentColor} strokeWidth="2.8" strokeLinecap="round" />
                    <path d="M46 168 L52 140 L60 142 L55 170 Z" fill={palette.outfitColor} stroke={palette.outfitDark} strokeWidth="1" />
                    <path d="M53 141 L55 127 L61 128 L59 142 Z" fill={skinFill} stroke={skinStroke} strokeWidth="1" />
                    <path
                      d="M54 128 C51 124, 51 119, 54 115 L59 112 C61 111.2, 62.5 113, 60.8 114.6 L57.5 117.2 L62.5 116.5 C64.2 116.3, 64.6 118.4, 62.8 119.2 L59 120.5 L62.5 121.5 C63.8 122, 63.5 124, 61.5 124.5 L58.5 125.5 C58 127.5, 56 129, 54 128 Z"
                      fill={skinFill}
                      stroke={skinStroke}
                      strokeWidth="1.05"
                      strokeLinejoin="round"
                    />
                  </g>
                )}

                {isThinking && (
                  <g>
                    <path d="M144 169 L126 144 L119 148 L135 173 Z" fill={palette.outfitColor} stroke={palette.outfitDark} strokeWidth="1" />
                    <path d="M124 146 L115 133 L109 136 L119 149 Z" fill={skinFill} stroke={skinStroke} strokeWidth="1" />
                    <path
                      d="M115 135 C117 130, 116 125, 112 122 L104 120.5 C102.2 120.3, 102 122.6, 103.8 123.3 L109.5 124.8 L105.5 126.2 C104.2 126.8, 104.5 128.8, 106.2 129 L110.5 129.5 L107.8 131.2 C106.8 132, 107.5 133.8, 109.2 134 C111.5 135.5, 113.8 136, 115 135 Z"
                      fill={skinFill}
                      stroke={skinStroke}
                      strokeWidth="1.05"
                      strokeLinejoin="round"
                    />
                  </g>
                )}

                {isEncouraging && (
                  <g className="teacher-wave">
                    <path d="M44 168 L49 142 L57 144 L53 170 Z" fill={palette.outfitColor} stroke={palette.outfitDark} strokeWidth="1" />
                    <path d="M50 143 L52 131 L58 132 L56 144 Z" fill={skinFill} stroke={skinStroke} strokeWidth="1" />
                    <path
                      d="M50 132 C49 127, 50 123, 53 121 L54 113.5 C54.2 111.5, 57.2 111.5, 57.2 113.8 L57 120.5 L61.5 121 C63.2 121.3, 63.4 123.6, 61.5 124.2 L62.2 126.5 C63 127.6, 62.2 129.2, 60.6 129.4 L60.2 131.5 C59.8 133, 57.8 133.8, 55 133.8 C52.5 133.8, 50.6 133.2, 50 132 Z"
                      fill={skinFill}
                      stroke={skinStroke}
                      strokeWidth="1.05"
                      strokeLinejoin="round"
                    />
                  </g>
                )}

                {isChecking && (
                  <g className="teacher-wave">
                    <path d="M152 169 L147 143 L139 145 L143 171 Z" fill={palette.outfitColor} stroke={palette.outfitDark} strokeWidth="1" />
                    <path d="M146 144 L144 132 L138 133 L140 145 Z" fill={skinFill} stroke={skinStroke} strokeWidth="1" />
                    <path
                      d="M144 133 C147 129, 148 124, 146.5 120 L147.8 113.5 C148 112, 146 111.5, 145.4 113 L143.6 118.5 L143.8 111.5 C143.8 109.8, 141.6 109.8, 141.4 111.5 L140.8 118.2 L139.6 112.5 C139.2 110.8, 137.1 111.2, 137.4 113 L138.4 119.5 L135.2 116.5 C133.8 115.4, 132.4 117, 133.6 118.5 L137.5 124.5 C137.2 128.5, 139.2 132.8, 144 133 Z"
                      fill={skinFill}
                      stroke={skinStroke}
                      strokeWidth="1.05"
                      strokeLinejoin="round"
                    />
                  </g>
                )}
              </g>
            </svg>
          </div>

          <p className="mt-2 text-center text-[11px] font-medium text-[#525866]">
            {meta.caption}
            {gesture && gesture !== "none" ? ` · ${gesture.replace(/_/g, " ")}` : ""}
          </p>

          {/* Interactive Expression Preview Pills */}
          <div className="mt-2 flex flex-wrap justify-center gap-1">
            {(Object.keys(EXPRESSION_META) as TutorExpression[]).map((expr) => (
              <button
                key={expr}
                type="button"
                onClick={() => onSelectExpression(expr)}
                className={`rounded-md px-1.5 py-0.5 text-[9px] font-semibold transition ${
                  expression === expr
                    ? "bg-[#14171f] text-white"
                    : "bg-[#f2efe9] text-[#525866] hover:bg-[#e5e0d8]"
                }`}
              >
                {EXPRESSION_META[expr].label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
