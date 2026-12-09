import { formatMathPlainUnicode, normalizeMathText } from "./math-format";
import type { AnimeNerdExpression, TutorExpression } from "./types";

export interface SpeechSegment {
  index: number;
  displayText: string;
  spokenText: string;
}

/**
 * Converts a math-formatted segment into natural, fluent spoken English for Web Speech API.
 * Handles asymptotic notation, fractions, exponents, subscripts, Greek letters, and operators.
 */
export function toNaturalSpokenText(rawSegment: string): string {
  if (!rawSegment) return "";

  let s = rawSegment;

  // Replace fenced code blocks with a brief spoken cue
  s = s.replace(/```[\s\S]*?```/g, " See the code block shown on screen. ");

  // Normalize LaTeX & strip stage directions first
  s = normalizeMathText(s);

  // Convert \frac{a}{b} -> "a over b"
  s = s.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, " $1 over $2 ");
  // Convert \sqrt{x} -> "square root of x"
  s = s.replace(/\\sqrt\{([^{}]+)\}/g, " square root of $1 ");

  // Strip markdown formatting
  s = s
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/^#{1,4}\s+/gm, "")
    .replace(/^[-•*]\s+/gm, "");

  // Common asymptotic & recurrence patterns
  s = s
    .replace(/Θ\s*\(([^)]+)\)/g, "theta of $1")
    .replace(/Ω\s*\(([^)]+)\)/g, "big omega of $1")
    .replace(/\bO\s*\(([^)]+)\)/g, "big O of $1")
    .replace(/T\s*\(\s*([A-Za-z0-9]+)\s*\/\s*([A-Za-z0-9]+)\s*\)/g, "T of $1 over $2")
    .replace(/\b([A-Za-z])\s*\(\s*([A-Za-z0-9]+)\s*\/\s*([A-Za-z0-9]+)\s*\)/g, "$1 of $2 over $3");

  // Logarithms with base: log_2 n or log_{b} a
  s = s
    .replace(/\blog_\{([^{}]+)\}\s*([A-Za-z0-9]+)/gi, "log base $1 of $2")
    .replace(/\blog_([A-Za-z0-9]+)\s*([A-Za-z0-9]+)/gi, "log base $1 of $2")
    .replace(/\bln\s*\(([^)]+)\)/gi, "natural log of $1");

  // Powers: n², n³, n^2, n^{k+1}, 2^n
  s = s
    .replace(/([A-Za-z0-9)])\s*²/g, "$1 squared")
    .replace(/([A-Za-z0-9)])\s*³/g, "$1 cubed")
    .replace(/([A-Za-z0-9)])\^2(?![0-9])/g, "$1 squared")
    .replace(/([A-Za-z0-9)])\^3(?![0-9])/g, "$1 cubed")
    .replace(/([A-Za-z0-9)])\^\{([^{}]+)\}/g, "$1 to the power of $2")
    .replace(/([A-Za-z0-9)])\^([+-]?[A-Za-z0-9]+)/g, "$1 to the power of $2");

  // Subscripts: a_i, x_{1}
  s = s
    .replace(/([A-Za-z])_\{([^{}]+)\}/g, "$1 sub $2")
    .replace(/\b([A-Za-z])_([0-9ijkmn])\b/g, "$1 sub $2");

  // Simple inline fractions like n/2, a/b (avoid URLs)
  s = s.replace(/\b([A-Za-z0-9]+)\s*\/\s*([A-Za-z0-9]+)\b/g, "$1 over $2");

  // Unicode math symbols -> spoken words
  const spokenSymbols: Array<[RegExp, string]> = [
    [/Θ/g, " theta "],
    [/Ω/g, " omega "],
    [/Ο/g, " big O "],
    [/Δ/g, " delta "],
    [/∑/g, " the sum of "],
    [/∏/g, " the product of "],
    [/∫/g, " the integral of "],
    [/√/g, " square root of "],
    [/∞/g, " infinity "],
    [/≤/g, " less than or equal to "],
    [/≥/g, " greater than or equal to "],
    [/≠/g, " not equal to "],
    [/≈/g, " approximately equal to "],
    [/≡/g, " equivalent to "],
    [/±/g, " plus or minus "],
    [/×/g, " times "],
    [/·/g, " times "],
    [/÷/g, " divided by "],
    [/∈/g, " in "],
    [/∉/g, " not in "],
    [/⊆/g, " is a subset of "],
    [/⊂/g, " is a proper subset of "],
    [/∪/g, " union "],
    [/∩/g, " intersection "],
    [/∅/g, " empty set "],
    [/∀/g, " for all "],
    [/∃/g, " there exists "],
    [/⇒/g, " implies "],
    [/⇔/g, " if and only if "],
    [/→/g, " goes to "],
    [/α/g, " alpha "],
    [/β/g, " beta "],
    [/γ/g, " gamma "],
    [/δ/g, " delta "],
    [/ε/g, " epsilon "],
    [/θ/g, " theta "],
    [/λ/g, " lambda "],
    [/μ/g, " mu "],
    [/π/g, " pi "],
    [/σ/g, " sigma "],
    [/φ/g, " phi "],
    [/ω/g, " omega "],
    [/=/g, " equals "],
  ];

  for (const [re, word] of spokenSymbols) {
    s = s.replace(re, word);
  }

  return s.replace(/\s+/g, " ").trim();
}

/**
 * Splits a tutor / doubt-solver explanation into clean, playable speech segments
 * (sentences / teaching points) suitable for Play, Pause/Resume, Rewind, and avatar choreography.
 */
export function splitSpeechSegments(rawText: string): SpeechSegment[] {
  if (!rawText || !rawText.trim()) return [];

  // Replace fenced code blocks with a clean marker sentence so speech stays concise
  const withoutCode = rawText
    .replace(/\r\n/g, "\n")
    .replace(/```[\s\S]*?```/g, "\nSee the code example shown on screen.\n");

  const lines = withoutCode
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const rawChunks: string[] = [];

  for (const line of lines) {
    // Split long paragraphs into natural sentences without breaking decimals (3.14) or e.g.
    const sentences = line
      .replace(/([.!?])\s+(?=[A-Z0-9ΘΩΟ∑√"'(])/g, "$1\n")
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);

    for (const sent of sentences) {
      if (sent.length > 220) {
        // Gently split very long sentences on semicolons or em-dashes
        const subParts = sent
          .split(/(?<=[;—])\s+/)
          .map((p) => p.trim())
          .filter(Boolean);
        rawChunks.push(...subParts);
      } else {
        rawChunks.push(sent);
      }
    }
  }

  const segments: SpeechSegment[] = [];
  for (const chunk of rawChunks) {
    const displayText = formatMathPlainUnicode(
      chunk
        .replace(/^#{1,4}\s+/, "")
        .replace(/^[-•*]\s+/, "")
        .replace(/^\d+[.)]\s+/, "")
        .replace(/\*\*/g, "")
    ).trim();
    const spokenText = toNaturalSpokenText(chunk);
    if (!spokenText) continue;
    segments.push({
      index: segments.length,
      displayText: displayText || spokenText,
      spokenText,
    });
  }

  return segments;
}

/**
 * Dynamically maps a teaching segment to the most expressive Anime Nerd facial expression.
 */
export function classifyAnimeNerdExpression(
  segmentText: string,
  index: number,
  total: number
): AnimeNerdExpression {
  const lower = segmentText.toLowerCase();

  // Check-in / question at the end or containing question mark
  if (
    segmentText.includes("?") ||
    /\b(does that click|make sense|sound clear|what do you think|try checking|can you see|ready to|still fuzzy)\b/.test(
      lower
    )
  ) {
    return "checking_understanding";
  }

  // Encouraging / confirming progress
  if (
    /\b(great|nice catch|awesome|exactly|well done|spot on|good question|you got|nailed|concept clear|perfect|brilliant)\b/.test(
      lower
    )
  ) {
    return "encouraging";
  }

  // Key insight, formula, trap, complexity, edge case -> iconic glasses push-up!
  if (
    /[ΘΩ∑∏√≤≥≠⇒]|O\(|T\(|=/.test(segmentText) ||
    /\b(key|trap|edge case|careful|notice|crucial|remember|pitfall|trick|proof|theorem|formula|complexity|base case|invariant|watch out|actually|here's why)\b/.test(
      lower
    )
  ) {
    return "focused_glasses";
  }

  // If last segment and not clearly anything else, check understanding or encourage
  if (index === total - 1 && total > 1) {
    return "checking_understanding";
  }

  return "explaining";
}

/**
 * Dynamically maps a teaching segment to the Dedicated Course Tutor's expression + gesture.
 */
export function classifyCourseTutorExpression(
  segmentText: string,
  index: number,
  total: number
): { expression: TutorExpression; gesture: string } {
  const lower = segmentText.toLowerCase();

  if (
    segmentText.includes("?") ||
    /\b(checkpoint|quiz|can you|what happens if|try|predict|your turn|does that make sense)\b/.test(
      lower
    )
  ) {
    return { expression: "quiz_mode", gesture: "raised_brow" };
  }

  if (
    /\b(great|nice|well done|exactly|correct|awesome|good job|spot on|solid|progress)\b/.test(lower)
  ) {
    return { expression: "encouraging", gesture: "warm_nod" };
  }

  if (
    /[ΘΩ∑∏√≤≥≠⇒]|O\(|T\(|=/.test(segmentText) ||
    /\b(key|rule|formula|theorem|trap|edge case|remember|crucial|complexity|base case|exam|slide|important|notice)\b/.test(
      lower
    )
  ) {
    return { expression: "pointing_rule", gesture: "point_formula" };
  }

  if (index === total - 1 && total > 1) {
    return { expression: "encouraging", gesture: "warm_nod" };
  }

  return { expression: "explaining", gesture: "open_hands" };
}

export interface SpeechTimelineItem {
  segment: SpeechSegment;
  baseStartSec: number;
  baseEndSec: number;
  baseDurationSec: number;
}

export interface SpeechTimeline {
  items: SpeechTimelineItem[];
  totalBaseSec: number;
}

// Average Web Speech API pacing at 1.0x rate (~155 WPM ≈ 15.2 chars/sec) + inter-segment breath
const BASE_CHARS_PER_SEC = 15.2;
const SEGMENT_PAUSE_SEC = 0.25;

export function buildSpeechTimeline(segments: SpeechSegment[]): SpeechTimeline {
  const items: SpeechTimelineItem[] = [];
  let cursor = 0;

  for (const segment of segments) {
    const dur = Math.max(0.85, segment.spokenText.length / BASE_CHARS_PER_SEC + SEGMENT_PAUSE_SEC);
    items.push({
      segment,
      baseStartSec: cursor,
      baseEndSec: cursor + dur,
      baseDurationSec: dur,
    });
    cursor += dur;
  }

  return { items, totalBaseSec: cursor };
}

/**
 * Aligns a character offset back to the start of the current word so resumed/scrubbed speech
 * never begins mid-word.
 */
export function alignCharOffsetToWordStart(text: string, approxChar: number): number {
  if (!text) return 0;
  const clamped = Math.max(0, Math.min(Math.floor(approxChar), text.length));
  if (clamped <= 0) return 0;
  if (clamped >= text.length) return text.length;
  let i = clamped;
  while (i > 0 && !/\s/.test(text[i - 1])) {
    i--;
  }
  return i;
}

/**
 * Maps a timeline position (in base 1x seconds) to an exact (segIdx, word-aligned charOffset).
 */
export function mapBaseTimeToSpeechPosition(
  timeline: SpeechTimeline,
  targetBaseSec: number
): { segIdx: number; charOffset: number; clampedBaseSec: number } {
  if (timeline.items.length === 0) {
    return { segIdx: 0, charOffset: 0, clampedBaseSec: 0 };
  }

  const maxSeek = Math.max(0, timeline.totalBaseSec - 0.05);
  const clamped = Math.max(0, Math.min(targetBaseSec, maxSeek));

  for (let i = 0; i < timeline.items.length; i++) {
    const item = timeline.items[i];
    if (clamped < item.baseEndSec || i === timeline.items.length - 1) {
      const ratio =
        item.baseDurationSec > 0
          ? Math.max(0, Math.min(1, (clamped - item.baseStartSec) / item.baseDurationSec))
          : 0;
      const text = item.segment.spokenText;
      const approxChar = Math.floor(ratio * text.length);

      // If essentially at the tail of this segment and a next segment exists, advance cleanly
      if (approxChar >= text.length - 3 && i < timeline.items.length - 1) {
        return {
          segIdx: i + 1,
          charOffset: 0,
          clampedBaseSec: timeline.items[i + 1].baseStartSec,
        };
      }

      const aligned = alignCharOffsetToWordStart(text, approxChar);
      const exactBase =
        item.baseStartSec +
        (text.length > 0 ? (aligned / text.length) * item.baseDurationSec : 0);
      return {
        segIdx: i,
        charOffset: aligned,
        clampedBaseSec: Math.max(0, Math.min(exactBase, timeline.totalBaseSec)),
      };
    }
  }

  return { segIdx: 0, charOffset: 0, clampedBaseSec: 0 };
}

export function mapSpeechPositionToBaseTime(
  timeline: SpeechTimeline,
  segIdx: number,
  charOffset: number
): number {
  const item = timeline.items[segIdx];
  if (!item) return 0;
  const len = Math.max(1, item.segment.spokenText.length);
  const frac = Math.max(0, Math.min(1, charOffset / len));
  return item.baseStartSec + frac * item.baseDurationSec;
}

export function formatTimeMMSS(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}
