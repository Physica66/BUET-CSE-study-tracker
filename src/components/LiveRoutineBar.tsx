"use client";

import React, { useEffect, useMemo, useState } from "react";
import { CalendarDays, Clock, MapPin, Radio, Sparkles } from "lucide-react";
import type { DayOfWeek, RoutineSlot } from "@/lib/types";

interface LiveRoutineBarProps {
  slots: RoutineSlot[];
  onOpenRoutine: () => void;
  onSelectCourse?: (courseId: number) => void;
}

const DAY_NAMES: DayOfWeek[] = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function LiveRoutineBar({
  slots,
  onOpenRoutine,
  onSelectCourse,
}: LiveRoutineBarProps) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const dayOfWeek: DayOfWeek = now ? DAY_NAMES[now.getDay()] : "Sunday";
  const dateLabel = now
    ? now.toLocaleDateString(undefined, {
        weekday: "long",
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "Loading date...";

  const timeLabel = now
    ? [
        String(now.getHours()).padStart(2, "0"),
        String(now.getMinutes()).padStart(2, "0"),
        String(now.getSeconds()).padStart(2, "0"),
      ].join(":")
    : "--:--:--";

  const todaySlots = useMemo(
    () =>
      slots
        .filter((s) => s.day_of_week === dayOfWeek && s.slot_type !== "break")
        .sort((a, b) => a.start_time.localeCompare(b.start_time)),
    [slots, dayOfWeek]
  );

  const status = useMemo(() => {
    if (!now || todaySlots.length === 0) return null;
    const nowMins = now.getHours() * 60 + now.getMinutes();

    const current = todaySlots.find(
      (s) => nowMins >= toMinutes(s.start_time) && nowMins < toMinutes(s.end_time)
    );
    if (current) {
      const rem = toMinutes(current.end_time) - nowMins;
      return { kind: "now" as const, slot: current, mins: rem };
    }

    const next = todaySlots.find((s) => toMinutes(s.start_time) > nowMins);
    if (next) {
      const wait = toMinutes(next.start_time) - nowMins;
      return { kind: "next" as const, slot: next, mins: wait };
    }

    return { kind: "done" as const };
  }, [now, todaySlots]);

  function formatDuration(mins: number) {
    if (mins < 60) return `${mins}m`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m ? `${h}h ${m}m` : `${h}h`;
  }

  return (
    <div className="mb-5 rounded-2xl border border-[#e5e0d8] bg-white px-4 py-3 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Live Date, Day & Ticking Clock */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#14171f] text-white">
              <Clock className="h-4 w-4" />
            </span>
            <div>
              <p className="font-mono text-sm font-bold leading-none text-[#14171f]">
                {timeLabel}
              </p>
              <p className="mt-1 text-[11px] font-medium text-[#525866]">{dateLabel}</p>
            </div>
          </div>

          <div className="hidden h-7 w-px bg-[#e5e0d8] sm:block" />

          {/* Current / Next Class Indicator */}
          {status?.kind === "now" ? (
            <div className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs">
              <Radio className="h-3.5 w-3.5 animate-pulse text-emerald-600" />
              <span className="font-bold text-emerald-900">NOW:</span>
              <span className="font-mono font-bold text-[#14171f]">
                {status.slot.course_code_raw}
              </span>
              {status.slot.room && (
                <span className="inline-flex items-center gap-0.5 text-[11px] text-emerald-800">
                  <MapPin className="h-3 w-3" /> {status.slot.room}
                </span>
              )}
              <span className="text-[11px] text-emerald-800">
                · ends in {formatDuration(status.mins)}
              </span>
            </div>
          ) : status?.kind === "next" ? (
            <div className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs">
              <span className="font-bold text-amber-900">NEXT:</span>
              <span className="font-mono font-bold text-[#14171f]">
                {status.slot.course_code_raw}
              </span>
              <span className="font-mono text-[11px] text-amber-900">
                {status.slot.start_time}–{status.slot.end_time}
              </span>
              <span className="text-[11px] text-amber-800">
                (in {formatDuration(status.mins)})
              </span>
              {status.slot.room && (
                <span className="text-[11px] text-amber-800">· {status.slot.room}</span>
              )}
            </div>
          ) : status?.kind === "done" ? (
            <span className="rounded-xl bg-[#f2efe9] px-3 py-1.5 text-xs font-semibold text-[#525866]">
              All {todaySlots.length} classes finished for {dayOfWeek}
            </span>
          ) : (
            <span className="rounded-xl bg-[#faf9f6] px-3 py-1.5 text-xs text-[#525866]">
              {slots.length === 0
                ? "No routine uploaded yet — upload your weekly routine for live class tracking"
                : `No scheduled classes on ${dayOfWeek}`}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenRoutine}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24]/10 px-3 py-1.5 text-xs font-semibold text-[#9b1c24] hover:bg-[#9b1c24]/15"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Routine & Today&apos;s Plan</span>
          <span className="sm:hidden">Routine</span>
        </button>
      </div>

      {/* Today's Class Strip */}
      {todaySlots.length > 0 && (
        <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto border-t border-[#efeae2] pt-2.5 no-scrollbar">
          <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#8c857b]">
            <CalendarDays className="h-3 w-3" /> Today:
          </span>
          {todaySlots.map((slot) => {
            const isNow = status?.kind === "now" && status.slot.id === slot.id;
            return (
              <button
                key={slot.id}
                type="button"
                onClick={() => {
                  if (slot.course_id && onSelectCourse) {
                    onSelectCourse(slot.course_id);
                  } else {
                    onOpenRoutine();
                  }
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] transition ${
                  isNow
                    ? "border-emerald-300 bg-emerald-50 font-bold text-emerald-900"
                    : "border-[#e5e0d8] bg-[#faf9f6] text-[#14171f] hover:border-[#9b1c24]/40"
                }`}
              >
                <span className="font-mono text-[10px] text-[#525866]">
                  {slot.start_time}
                </span>
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: slot.course_color || "#9b1c24" }}
                />
                <span className="font-mono font-bold">{slot.course_code_raw}</span>
                {slot.slot_type === "sessional" && (
                  <span className="rounded bg-amber-100 px-1 text-[9px] font-bold uppercase text-amber-900">
                    Lab
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
