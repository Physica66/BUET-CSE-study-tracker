"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw, SkipBack, SkipForward, Volume2 } from "lucide-react";
import {
  resolveCourseSpeechVoice,
  type CourseVoiceProfile,
} from "@/lib/course-personas";
import {
  alignCharOffsetToWordStart,
  buildSpeechTimeline,
  formatTimeMMSS,
  mapBaseTimeToSpeechPosition,
  mapSpeechPositionToBaseTime,
  splitSpeechSegments,
  type SpeechSegment,
} from "@/lib/speech-teaching";

interface VoicePlaybackBarProps {
  text: string;
  label?: string;
  compact?: boolean;
  autoPlaySignal?: number;
  voiceProfile?: CourseVoiceProfile;
  onSegmentChange?: (segment: SpeechSegment, isPlaying: boolean) => void;
  onSpeakingChange?: (isSpeaking: boolean) => void;
}

const SPEED_OPTIONS = [0.85, 1, 1.25, 1.5, 2] as const;

export function VoicePlaybackBar({
  text,
  label = "Voice Read-Aloud",
  compact = false,
  autoPlaySignal = 0,
  voiceProfile,
  onSegmentChange,
  onSpeakingChange,
}: VoicePlaybackBarProps) {
  const segments = useMemo(() => splitSpeechSegments(text), [text]);
  const timeline = useMemo(() => buildSpeechTimeline(segments), [segments]);

  const [status, setStatus] = useState<"idle" | "playing" | "paused">("idle");
  const [currentIdx, setCurrentIdx] = useState(0);
  const [elapsedBaseSec, setElapsedBaseSec] = useState(0);
  const [rate, setRate] = useState<number>(1);
  const [supported, setSupported] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceOverride, setVoiceOverride] = useState<string>("");

  const storageKey = voiceProfile?.courseCode
    ? `buet-voice-override:${voiceProfile.courseCode}`
    : "buet-voice-override:default";

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) setVoiceOverride(saved);
      else setVoiceOverride("");
    } catch {
      // Ignore storage restrictions
    }
  }, [storageKey]);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      if (list && list.length > 0) {
        const en = list.filter((v) => /^en/i.test(v.lang));
        setVoices(en.length > 0 ? en : list);
      }
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.("voiceschanged", loadVoices);
    };
  }, []);

  const selectedVoice = useMemo(
    () => resolveCourseSpeechVoice(voices, voiceProfile, voiceOverride || null),
    [voices, voiceProfile, voiceOverride]
  );
  const selectedVoiceRef = useRef<SpeechSynthesisVoice | null>(selectedVoice);
  selectedVoiceRef.current = selectedVoice;
  const voiceProfileRef = useRef(voiceProfile);
  voiceProfileRef.current = voiceProfile;

  // Refs for accurate, closure-safe position tracking across Pause, Resume, Scrub, ±5s, and Speed changes
  const sessionRef = useRef(0);
  const statusRef = useRef<"idle" | "playing" | "paused">("idle");
  const rateRef = useRef(rate);
  const activeSegIdxRef = useRef(0);
  const activeCharOffsetRef = useRef(0);
  const elapsedBaseSecRef = useRef(0);
  const utterStartMsRef = useRef(0);
  const utterStartCharRef = useRef(0);
  const utterHasBoundaryRef = useRef(false);
  const isDraggingRef = useRef(false);
  const wasPlayingBeforeDragRef = useRef(false);
  const tickerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const onSegmentChangeRef = useRef(onSegmentChange);
  onSegmentChangeRef.current = onSegmentChange;
  const onSpeakingChangeRef = useRef(onSpeakingChange);
  onSpeakingChangeRef.current = onSpeakingChange;

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setSupported(false);
    }
  }, []);

  const stopTicker = useCallback(() => {
    if (tickerRef.current) {
      clearInterval(tickerRef.current);
      tickerRef.current = null;
    }
  }, []);

  const stopSpeechEngine = useCallback(() => {
    sessionRef.current += 1;
    stopTicker();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser cancel quirks
      }
    }
  }, [stopTicker]);

  const syncPositionState = useCallback(
    (segIdx: number, charOffset: number, baseSec: number) => {
      const clampedSeg = Math.max(0, Math.min(segIdx, Math.max(0, segments.length - 1)));
      const clampedBase = Math.max(0, Math.min(baseSec, timeline.totalBaseSec));
      activeSegIdxRef.current = clampedSeg;
      activeCharOffsetRef.current = charOffset;
      elapsedBaseSecRef.current = clampedBase;
      setCurrentIdx(clampedSeg);
      if (!isDraggingRef.current) {
        setElapsedBaseSec(clampedBase);
      }
    },
    [segments.length, timeline.totalBaseSec]
  );

  const speakFromPosition = useCallback(
    (startSegIdx: number, startCharOffset = 0) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      if (segments.length === 0 || timeline.items.length === 0) return;

      const clampedSeg = Math.max(0, Math.min(startSegIdx, segments.length - 1));
      stopSpeechEngine();
      const mySession = sessionRef.current;

      statusRef.current = "playing";
      setStatus("playing");
      onSpeakingChangeRef.current?.(true);

      const runFrom = (idx: number, initialCharOffset: number) => {
        if (sessionRef.current !== mySession) return;
        if (idx >= segments.length) {
          stopTicker();
          statusRef.current = "idle";
          setStatus("idle");
          syncPositionState(0, 0, 0);
          onSpeakingChangeRef.current?.(false);
          return;
        }

        const seg = segments[idx];
        const item = timeline.items[idx];
        const fullText = seg.spokenText;
        let alignedOffset =
          initialCharOffset > 0
            ? alignCharOffsetToWordStart(fullText, initialCharOffset)
            : 0;

        // If at the tail end of this segment, seamlessly continue on the next segment
        if (alignedOffset >= fullText.length - 2 && idx < segments.length - 1) {
          runFrom(idx + 1, 0);
          return;
        }
        if (alignedOffset >= fullText.length) {
          alignedOffset = 0;
        }

        const spokenSlice = fullText.slice(alignedOffset).trim();
        if (!spokenSlice) {
          runFrom(idx + 1, 0);
          return;
        }

        const startBase = mapSpeechPositionToBaseTime(timeline, idx, alignedOffset);
        syncPositionState(idx, alignedOffset, startBase);
        onSegmentChangeRef.current?.(seg, true);

        utterStartMsRef.current = performance.now();
        utterStartCharRef.current = alignedOffset;
        utterHasBoundaryRef.current = false;

        // Smooth 100ms progress & char-offset ticker (works even on iOS Safari where onboundary is sparse)
        stopTicker();
        tickerRef.current = setInterval(() => {
          if (sessionRef.current !== mySession || statusRef.current !== "playing") return;
          const elapsedWallSec = (performance.now() - utterStartMsRef.current) / 1000;
          const elapsedBaseDelta = elapsedWallSec * rateRef.current;

          if (!utterHasBoundaryRef.current) {
            const estCharsSpoken = Math.floor(elapsedBaseDelta * 15.2);
            const nextChar = Math.min(fullText.length, utterStartCharRef.current + estCharsSpoken);
            activeCharOffsetRef.current = nextChar;
            const nextBase = Math.min(
              item.baseEndSec - 0.05,
              startBase + elapsedBaseDelta
            );
            elapsedBaseSecRef.current = nextBase;
            if (!isDraggingRef.current) {
              setElapsedBaseSec(nextBase);
            }
          } else {
            // Even with onboundary, gently advance elapsed time between word boundaries
            const nextBase = Math.min(
              item.baseEndSec - 0.05,
              Math.max(
                elapsedBaseSecRef.current,
                mapSpeechPositionToBaseTime(timeline, idx, activeCharOffsetRef.current)
              )
            );
            elapsedBaseSecRef.current = nextBase;
            if (!isDraggingRef.current) {
              setElapsedBaseSec(nextBase);
            }
          }
        }, 100);

        const utter = new SpeechSynthesisUtterance(spokenSlice);
        utter.rate = Math.min(2.2, Math.max(0.5, rateRef.current * (voiceProfileRef.current?.baseRate ?? 1)));
        utter.pitch = voiceProfileRef.current?.pitch ?? 1.0;
        utter.lang = selectedVoiceRef.current?.lang || "en-US";
        if (selectedVoiceRef.current) {
          utter.voice = selectedVoiceRef.current;
        }

        utter.onboundary = (ev) => {
          if (sessionRef.current !== mySession || statusRef.current !== "playing") return;
          if (typeof ev.charIndex === "number" && ev.charIndex >= 0) {
            utterHasBoundaryRef.current = true;
            const exactChar = Math.min(fullText.length, alignedOffset + ev.charIndex);
            activeCharOffsetRef.current = exactChar;
            const exactBase = mapSpeechPositionToBaseTime(timeline, idx, exactChar);
            elapsedBaseSecRef.current = exactBase;
            if (!isDraggingRef.current) {
              setElapsedBaseSec(exactBase);
            }
          }
        };

        utter.onend = () => {
          if (sessionRef.current !== mySession) return;
          stopTicker();
          runFrom(idx + 1, 0);
        };

        utter.onerror = (ev) => {
          if (sessionRef.current !== mySession) return;
          if (ev.error === "canceled" || ev.error === "interrupted") return;
          stopTicker();
          statusRef.current = "idle";
          setStatus("idle");
          onSpeakingChangeRef.current?.(false);
        };

        try {
          window.speechSynthesis.speak(utter);
        } catch {
          stopTicker();
          statusRef.current = "idle";
          setStatus("idle");
          onSpeakingChangeRef.current?.(false);
        }
      };

      runFrom(clampedSeg, startCharOffset);
    },
    [segments, timeline, stopSpeechEngine, stopTicker, syncPositionState]
  );

  // Reset cleanly when underlying explanation text changes
  useEffect(() => {
    stopSpeechEngine();
    statusRef.current = "idle";
    setStatus("idle");
    activeSegIdxRef.current = 0;
    activeCharOffsetRef.current = 0;
    elapsedBaseSecRef.current = 0;
    setCurrentIdx(0);
    setElapsedBaseSec(0);
    onSpeakingChangeRef.current?.(false);
  }, [text, stopSpeechEngine]);

  // Optional auto-play trigger
  const prevAutoSignalRef = useRef(autoPlaySignal);
  useEffect(() => {
    if (autoPlaySignal > 0 && autoPlaySignal !== prevAutoSignalRef.current) {
      prevAutoSignalRef.current = autoPlaySignal;
      if (segments.length > 0 && supported) {
        speakFromPosition(0, 0);
      }
    }
  }, [autoPlaySignal, segments.length, supported, speakFromPosition]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopSpeechEngine();
      onSpeakingChangeRef.current?.(false);
    };
  }, [stopSpeechEngine]);

  if (!supported || segments.length === 0) return null;

  function handlePlayOrResume() {
    if (statusRef.current === "playing") return;
    if (statusRef.current === "paused") {
      speakFromPosition(activeSegIdxRef.current, activeCharOffsetRef.current);
    } else {
      speakFromPosition(0, 0);
    }
  }

  function handlePause() {
    if (statusRef.current !== "playing") return;
    const savedSeg = activeSegIdxRef.current;
    const savedChar = activeCharOffsetRef.current;
    const savedBase = elapsedBaseSecRef.current;

    stopSpeechEngine();
    statusRef.current = "paused";
    setStatus("paused");
    syncPositionState(savedSeg, savedChar, savedBase);
    onSpeakingChangeRef.current?.(false);
    if (segments[savedSeg]) {
      onSegmentChangeRef.current?.(segments[savedSeg], false);
    }
  }

  function seekToBaseTime(targetBaseSec: number, autoPlayOverride?: boolean) {
    const mapped = mapBaseTimeToSpeechPosition(timeline, targetBaseSec);
    const shouldPlay =
      autoPlayOverride !== undefined ? autoPlayOverride : statusRef.current === "playing";

    if (shouldPlay) {
      speakFromPosition(mapped.segIdx, mapped.charOffset);
    } else {
      stopSpeechEngine();
      statusRef.current = mapped.clampedBaseSec > 0 ? "paused" : "idle";
      setStatus(statusRef.current);
      syncPositionState(mapped.segIdx, mapped.charOffset, mapped.clampedBaseSec);
      onSpeakingChangeRef.current?.(false);
      if (segments[mapped.segIdx]) {
        onSegmentChangeRef.current?.(segments[mapped.segIdx], false);
      }
    }
  }

  function handleRewind() {
    // Step back ~5 wall-clock seconds (or at least 1 segment if current segment is short)
    const stepBase = 5 * rateRef.current;
    const targetByTime = Math.max(0, elapsedBaseSecRef.current - stepBase);
    const prevSegStart =
      activeSegIdxRef.current > 0
        ? timeline.items[activeSegIdxRef.current - 1].baseStartSec
        : 0;
    const target =
      elapsedBaseSecRef.current - timeline.items[activeSegIdxRef.current].baseStartSec < 1.5
        ? prevSegStart
        : Math.min(targetByTime, elapsedBaseSecRef.current - 1.5);
    seekToBaseTime(Math.max(0, target));
  }

  function handleForward() {
    // Step ahead ~5 wall-clock seconds (or next segment)
    const stepBase = 5 * rateRef.current;
    const nextSegStart =
      activeSegIdxRef.current < timeline.items.length - 1
        ? timeline.items[activeSegIdxRef.current + 1].baseStartSec
        : Math.max(0, timeline.totalBaseSec - 0.15);
    const targetByTime = Math.min(timeline.totalBaseSec - 0.15, elapsedBaseSecRef.current + stepBase);
    const target = Math.max(targetByTime, Math.min(nextSegStart, timeline.totalBaseSec - 0.15));
    seekToBaseTime(target);
  }

  function handleRestart() {
    speakFromPosition(0, 0);
  }

  /**
   * Speed change handler: NEVER resets to beginning or earlier chunk.
   * Preserves exact (segIdx, charOffset) & resumes right from current spot at the new speed!
   */
  function handleSelectSpeed(nextRate: number) {
    if (nextRate === rateRef.current) return;
    const savedSeg = activeSegIdxRef.current;
    const savedChar = activeCharOffsetRef.current;
    const savedBase = elapsedBaseSecRef.current;
    const wasPlaying = statusRef.current === "playing";

    rateRef.current = nextRate;
    setRate(nextRate);

    if (wasPlaying) {
      // Map current exact elapsed time / char offset and immediately resume from that exact spot
      const segText = segments[savedSeg]?.spokenText || "";
      const safeChar =
        savedChar > 0
          ? alignCharOffsetToWordStart(segText, savedChar)
          : mapBaseTimeToSpeechPosition(timeline, savedBase).charOffset;
      speakFromPosition(savedSeg, safeChar);
    } else {
      // Stay paused/idle at the exact same spot
      syncPositionState(savedSeg, savedChar, savedBase);
    }
  }

  // Scrubber drag/click handlers
  function handleScrubStart() {
    if (isDraggingRef.current) return;
    isDraggingRef.current = true;
    setIsDragging(true);
    wasPlayingBeforeDragRef.current = statusRef.current === "playing";
  }

  function handleScrubInput(nextBase: number) {
    setElapsedBaseSec(nextBase);
    const mapped = mapBaseTimeToSpeechPosition(timeline, nextBase);
    setCurrentIdx(mapped.segIdx);
  }

  function handleScrubCommit(nextBase: number) {
    if (!isDraggingRef.current) return;
    const resumePlay = wasPlayingBeforeDragRef.current;
    isDraggingRef.current = false;
    setIsDragging(false);
    seekToBaseTime(nextBase, resumePlay);
  }

  const activeSeg = segments[Math.min(currentIdx, segments.length - 1)];
  const displayElapsedSec = elapsedBaseSec / Math.max(0.5, rate);
  const displayTotalSec = timeline.totalBaseSec / Math.max(0.5, rate);
  const progressPct =
    timeline.totalBaseSec > 0
      ? Math.max(0, Math.min(100, (elapsedBaseSec / timeline.totalBaseSec) * 100))
      : 0;

  return (
    <div
      className={`rounded-xl border border-[#e5e0d8] bg-white/95 ${
        compact ? "px-2.5 py-2" : "px-3 py-2.5"
      } space-y-2`}
    >
      {/* Top Row: Label + Segment Counter + Transport Controls */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <Volume2
            className={`h-3.5 w-3.5 shrink-0 ${
              status === "playing" ? "text-[#9b1c24] animate-pulse" : "text-[#525866]"
            }`}
          />
          <span className="truncate text-[11px] font-bold text-[#14171f]">{label}</span>
          <span className="rounded-md bg-[#f2efe9] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#525866]">
            {currentIdx + 1}/{segments.length}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {/* Rewind (-5s / prev segment) */}
          <button
            type="button"
            onClick={handleRewind}
            disabled={elapsedBaseSec <= 0.05 && status === "idle"}
            className="inline-flex items-center gap-0.5 rounded-lg border border-[#dcd6cc] bg-[#faf9f6] px-1.5 py-1 text-[10px] font-semibold text-[#14171f] hover:bg-[#f2efe9] disabled:opacity-40"
            title="Rewind 5 seconds / previous segment"
          >
            <SkipBack className="h-3 w-3" /> -5s
          </button>

          {/* Play / Pause / Resume */}
          {status === "playing" ? (
            <button
              type="button"
              onClick={handlePause}
              className="inline-flex items-center gap-1 rounded-lg bg-[#14171f] px-2.5 py-1 text-[10px] font-bold text-white hover:bg-black"
              title="Pause playback"
            >
              <Pause className="h-3 w-3" /> Pause
            </button>
          ) : (
            <button
              type="button"
              onClick={handlePlayOrResume}
              className="inline-flex items-center gap-1 rounded-lg bg-[#9b1c24] px-2.5 py-1 text-[10px] font-bold text-white hover:bg-[#78131a]"
              title={status === "paused" ? "Resume from current spot" : "Play explanation aloud"}
            >
              <Play className="h-3 w-3" /> {status === "paused" ? "Resume" : "Play"}
            </button>
          )}

          {/* Forward (+5s / next segment) */}
          <button
            type="button"
            onClick={handleForward}
            disabled={elapsedBaseSec >= timeline.totalBaseSec - 0.2}
            className="inline-flex items-center gap-0.5 rounded-lg border border-[#dcd6cc] bg-[#faf9f6] px-1.5 py-1 text-[10px] font-semibold text-[#14171f] hover:bg-[#f2efe9] disabled:opacity-40"
            title="Forward 5 seconds / next segment"
          >
            +5s <SkipForward className="h-3 w-3" />
          </button>

          {/* Restart From 0:00 */}
          <button
            type="button"
            onClick={handleRestart}
            className="inline-flex items-center rounded-lg border border-[#dcd6cc] bg-[#faf9f6] p-1 text-[#525866] hover:bg-[#f2efe9] hover:text-[#14171f]"
            title="Restart from 0:00"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Interactive Clickable / Draggable Time-Leveled Scrubber Bar */}
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <span className="w-8 shrink-0 font-mono text-[10px] font-semibold text-[#525866]">
            {formatTimeMMSS(displayElapsedSec)}
          </span>
          <div className="relative flex flex-1 items-center">
            <input
              type="range"
              aria-label="Voice playback time scrubber"
              min={0}
              max={Math.max(0.1, timeline.totalBaseSec)}
              step={0.05}
              value={Math.min(elapsedBaseSec, timeline.totalBaseSec)}
              onPointerDown={handleScrubStart}
              onTouchStart={handleScrubStart}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (isDraggingRef.current) {
                  handleScrubInput(v);
                } else {
                  // Single click or keyboard arrow seek
                  seekToBaseTime(v);
                }
              }}
              onPointerUp={(e) =>
                handleScrubCommit(Number((e.target as HTMLInputElement).value))
              }
              onTouchEnd={(e) =>
                handleScrubCommit(Number((e.target as HTMLInputElement).value))
              }
              style={{
                background: `linear-gradient(to right, #9b1c24 ${progressPct}%, #e5e0d8 ${progressPct}%)`,
              }}
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full accent-[#9b1c24]"
            />
          </div>
          <span className="w-8 shrink-0 text-right font-mono text-[10px] font-semibold text-[#8c857b]">
            {formatTimeMMSS(displayTotalSec)}
          </span>
        </div>

        {/* Speed Selector + Optional Manual Voice Override Dropdown */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
          <div className="flex items-center gap-1">
            <span className="text-[9px] font-bold uppercase tracking-wider text-[#8c857b]">
              Speed:
            </span>
            {SPEED_OPTIONS.map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => handleSelectSpeed(spd)}
                className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold transition ${
                  rate === spd
                    ? "bg-[#14171f] text-white"
                    : "bg-[#f2efe9] text-[#525866] hover:bg-[#e5e0d8]"
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            {isDragging && (
              <span className="font-mono text-[9px] font-semibold text-[#9b1c24]">
                Seeking...
              </span>
            )}
            {voices.length > 0 && (
              <select
                aria-label="Override speaker voice"
                value={voiceOverride}
                onChange={(e) => {
                  const val = e.target.value;
                  setVoiceOverride(val);
                  try {
                    if (val) window.localStorage.setItem(storageKey, val);
                    else window.localStorage.removeItem(storageKey);
                  } catch {
                    // Ignore storage error
                  }
                  if (statusRef.current === "playing") {
                    const nextVoice = resolveCourseSpeechVoice(voices, voiceProfile, val || null);
                    selectedVoiceRef.current = nextVoice;
                    speakFromPosition(activeSegIdxRef.current, activeCharOffsetRef.current);
                  }
                }}
                className="max-w-32 truncate rounded-md border border-[#dcd6cc] bg-[#faf9f6] px-1.5 py-0.5 text-[10px] font-medium text-[#525866] focus:border-[#9b1c24] focus:outline-none"
                title="Override browser speech voice for this course"
              >
                <option value="">
                  Auto ({selectedVoice?.name?.split(" ")[0] || voiceProfile?.voiceLabel || "Default"})
                </option>
                {voices.slice(0, 25).map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      </div>

      {/* Live Current Segment Caption */}
      {(status !== "idle" || elapsedBaseSec > 0.05 || isDragging) && activeSeg && (
        <p className="truncate text-[10px] text-[#525866]">
          <span className="font-semibold text-[#9b1c24]">
            {isDragging ? "Jump to:" : status === "playing" ? "Speaking:" : "Paused at:"}
          </span>{" "}
          {activeSeg.displayText}
        </p>
      )}
    </div>
  );
}
