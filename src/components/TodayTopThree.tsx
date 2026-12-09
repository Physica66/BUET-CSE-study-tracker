"use client";

import React, { useState } from "react";
import { CheckSquare, Pin, Plus, Square, Trash2 } from "lucide-react";
import type { Course, TodayFocusPin } from "@/lib/types";

interface TodayTopThreeProps {
  pins: TodayFocusPin[];
  courses: Course[];
  onRefresh: () => void;
  onJumpCourse: (courseId: number) => void;
}

export function TodayTopThree({
  pins,
  courses,
  onRefresh,
  onJumpCourse,
}: TodayTopThreeProps) {
  const [title, setTitle] = useState("");
  const [courseId, setCourseId] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const doneCount = pins.filter((p) => p.completed === 1).length;
  const isFull = pins.length >= 3;

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || isFull) return;
    setErr(null);
    const res = await fetch("/api/focus-pins", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: title.trim(),
        course_id: courseId ? Number(courseId) : null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErr(data.error || "Could not pin item");
      return;
    }
    setTitle("");
    setCourseId("");
    onRefresh();
  }

  async function toggleDone(pin: TodayFocusPin) {
    await fetch(`/api/focus-pins/${pin.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ completed: pin.completed ? 0 : 1 }),
    });
    onRefresh();
  }

  async function removePin(id: number) {
    await fetch(`/api/focus-pins/${id}`, { method: "DELETE" });
    onRefresh();
  }

  return (
    <section className="rounded-2xl border border-[#9b1c24]/25 bg-white p-5 shadow-xs space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#9b1c24] text-white">
            <Pin className="h-3.5 w-3.5" />
          </span>
          <div>
            <h3 className="text-sm font-bold text-[#14171f]">Today&apos;s Top 3 Focus Pins</h3>
            <p className="text-[11px] text-[#525866]">
              Lock onto your 3 highest-leverage targets today (max 3).
            </p>
          </div>
        </div>
        <span className="rounded-full bg-[#f2efe9] px-2.5 py-0.5 font-mono text-xs font-bold text-[#14171f]">
          {doneCount}/{pins.length || 3} done
        </span>
      </div>

      {pins.length > 0 && (
        <div className="space-y-2">
          {pins.map((pin, i) => {
            const done = pin.completed === 1;
            return (
              <div
                key={pin.id}
                className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 transition ${
                  done
                    ? "border-emerald-200 bg-emerald-50/50"
                    : "border-[#e5e0d8] bg-[#faf9f6]"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => toggleDone(pin)}
                    className={done ? "text-emerald-600" : "text-[#8c857b] hover:text-[#14171f]"}
                  >
                    {done ? <CheckSquare className="h-4.5 w-4.5" /> : <Square className="h-4.5 w-4.5" />}
                  </button>
                  <span className="font-mono text-xs font-bold text-[#9b1c24]">#{i + 1}</span>
                  {pin.course_code && (
                    <button
                      type="button"
                      onClick={() => pin.course_id && onJumpCourse(pin.course_id)}
                      className="shrink-0 rounded bg-[#14171f] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white hover:bg-[#9b1c24]"
                    >
                      {pin.course_code}
                    </button>
                  )}
                  <span
                    className={`truncate text-xs font-semibold ${
                      done ? "text-emerald-900 line-through" : "text-[#14171f]"
                    }`}
                  >
                    {pin.title}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => removePin(pin.id)}
                  className="rounded p-1 text-[#8c857b] hover:bg-rose-50 hover:text-rose-700"
                  title="Unpin"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {!isFull && (
        <form onSubmit={handleAdd} className="flex flex-col gap-2 sm:flex-row">
          <select
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
            className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-2.5 py-2 text-xs font-semibold sm:w-32"
          >
            <option value="">Course</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={`Pin priority #${pins.length + 1} (e.g. Solve 3 CSE 105 DP Term Final Qs)...`}
            className="flex-1 rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs focus:border-[#9b1c24] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex shrink-0 items-center justify-center gap-1 rounded-xl bg-[#9b1c24] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#78131a]"
          >
            <Plus className="h-3.5 w-3.5" /> Pin
          </button>
        </form>
      )}
      {err && <p className="text-xs text-rose-700">{err}</p>}
    </section>
  );
}
