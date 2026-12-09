"use client";

import React, { useMemo, useState } from "react";
import {
  CalendarDays,
  Check,
  Clock,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { formatClientApiError } from "@/lib/gemini-errors";
import type {
  Course,
  DailyStudyPlanRecord,
  DayOfWeek,
  RoutineSlot,
  RoutineSlotType,
} from "@/lib/types";

interface RoutinePlannerProps {
  courses: Course[];
  slots: RoutineSlot[];
  todayPlan: DailyStudyPlanRecord | null;
  geminiConfigured: boolean;
  onRefresh: () => void;
  onOpenSettings: () => void;
}

const DAYS: DayOfWeek[] = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const CATEGORY_META: Record<string, { label: string; cls: string }> = {
  pre_class: { label: "Pre-Class", cls: "bg-sky-50 text-sky-800 border-sky-200" },
  post_class: { label: "Post-Class", cls: "bg-indigo-50 text-indigo-800 border-indigo-200" },
  exam_roi: { label: "Exam ROI", cls: "bg-rose-50 text-rose-800 border-rose-200" },
  mistake_fix: { label: "Mistake Fix", cls: "bg-amber-50 text-amber-900 border-amber-200" },
  lab_viva: { label: "Lab / Viva", cls: "bg-teal-50 text-teal-800 border-teal-200" },
  recall_feynman: { label: "Recall / Feynman", cls: "bg-violet-50 text-violet-800 border-violet-200" },
};

export function RoutinePlanner({
  courses,
  slots,
  todayPlan,
  geminiConfigured,
  onRefresh,
  onOpenSettings,
}: RoutinePlannerProps) {
  const [routineFile, setRoutineFile] = useState<File | null>(null);
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadFeedback, setUploadFeedback] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Daily Suggestions state
  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  // Manual Add / Edit Slot state
  const [showAdd, setShowAdd] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [dayOfWeek, setDayOfWeek] = useState<DayOfWeek>("Sunday");
  const [startTime, setStartTime] = useState("08:00");
  const [endTime, setEndTime] = useState("08:50");
  const [courseCodeRaw, setCourseCodeRaw] = useState(courses[0]?.code || "CSE 105");
  const [slotType, setSlotType] = useState<RoutineSlotType>("lecture");
  const [room, setRoom] = useState("");
  const [notes, setNotes] = useState("");

  const todayName = DAYS[new Date().getDay()];

  const slotsByDay = useMemo(() => {
    const map = new Map<DayOfWeek, RoutineSlot[]>();
    for (const d of DAYS) map.set(d, []);
    for (const s of slots) {
      if (!map.has(s.day_of_week)) map.set(s.day_of_week, []);
      map.get(s.day_of_week)!.push(s);
    }
    return DAYS.map((d) => ({
      day: d,
      items: (map.get(d) || []).sort((a, b) => a.start_time.localeCompare(b.start_time)),
    })).filter(
      (g) => g.items.length > 0 || ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"].includes(g.day)
    );
  }, [slots]);

  async function handleUploadRoutine(e: React.FormEvent) {
    e.preventDefault();
    if (!routineFile) return;
    if (!geminiConfigured) {
      onOpenSettings();
      return;
    }
    setUploading(true);
    setUploadFeedback(null);
    setUploadError(null);
    try {
      const fd = new FormData();
      fd.append("file", routineFile);
      fd.append("replace_existing", String(replaceExisting));
      const res = await fetch("/api/routine/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to parse routine");
      setUploadFeedback(
        `Parsed & saved ${data.insertedCount} weekly slots via Gemini 4 Hydrogen.${
          data.notes ? ` (${data.notes})` : ""
        }`
      );
      setRoutineFile(null);
      onRefresh();
    } catch (err) {
      setUploadError(formatClientApiError(err, "Routine upload failed"));
    } finally {
      setUploading(false);
    }
  }

  async function handleGenerateDailyPlan() {
    if (!geminiConfigured) {
      onOpenSettings();
      return;
    }
    setGeneratingPlan(true);
    setPlanError(null);
    try {
      const now = new Date();
      const res = await fetch("/api/routine/daily-suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planDate: now.toLocaleDateString("en-CA"),
          dayOfWeek: DAYS[now.getDay()],
          currentTime: `${String(now.getHours()).padStart(2, "0")}:${String(
            now.getMinutes()
          ).padStart(2, "0")}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate daily suggestions");
      onRefresh();
    } catch (err) {
      setPlanError(formatClientApiError(err, "Daily suggestions failed"));
    } finally {
      setGeneratingPlan(false);
    }
  }

  function startEditSlot(slot: RoutineSlot) {
    setEditingId(slot.id);
    setShowAdd(true);
    setDayOfWeek(slot.day_of_week);
    setStartTime(slot.start_time);
    setEndTime(slot.end_time);
    setCourseCodeRaw(slot.course_code_raw);
    setSlotType(slot.slot_type);
    setRoom(slot.room || "");
    setNotes(slot.notes || "");
  }

  async function handleSaveSlot(e: React.FormEvent) {
    e.preventDefault();
    if (editingId) {
      await fetch(`/api/routine/slots/${editingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          day_of_week: dayOfWeek,
          start_time: startTime,
          end_time: endTime,
          course_code_raw: courseCodeRaw,
          slot_type: slotType,
          room,
          notes,
        }),
      });
    } else {
      await fetch("/api/routine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          day_of_week: dayOfWeek,
          start_time: startTime,
          end_time: endTime,
          course_code_raw: courseCodeRaw,
          slot_type: slotType,
          room,
          notes,
        }),
      });
    }
    setEditingId(null);
    setShowAdd(false);
    setRoom("");
    setNotes("");
    onRefresh();
  }

  async function handleDeleteSlot(id: number) {
    await fetch(`/api/routine/slots/${id}`, { method: "DELETE" });
    onRefresh();
  }

  return (
    <div className="space-y-6">
      <div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#9b1c24]/10 px-3 py-1 font-mono text-[11px] font-bold text-[#9b1c24]">
          Weekly Routine · Live Schedule · Gemini 4 Hydrogen
        </span>
        <h2 className="mt-2 text-xl font-bold tracking-tight text-[#14171f] sm:text-2xl">
          Class Routine & Today&apos;s Study Suggestions
        </h2>
        <p className="mt-1 text-xs text-[#525866] sm:text-sm">
          Upload your BUET CSE 1-2 routine image/PDF once or add slots manually — then generate a daily plan synchronized with today&apos;s classes, exam ROI, mistakes, labs, and recall status.
        </p>
      </div>

      {/* TODAY'S STUDY SUGGESTIONS CARD */}
      <section className="rounded-2xl border border-[#9b1c24]/25 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-[#14171f]">
              <Sparkles className="h-4 w-4 text-[#9b1c24]" />
              Today&apos;s Study Suggestions ({todayName})
            </h3>
            <p className="mt-0.5 text-xs text-[#525866]">
              Synthesized by Gemini 4 Hydrogen from today&apos;s routine, high-ROI unsolved topics, Mistake Graveyard, pending labs, and due recall cards.
            </p>
          </div>
          <button
            type="button"
            onClick={handleGenerateDailyPlan}
            disabled={generatingPlan}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#78131a] disabled:opacity-50"
          >
            {generatingPlan ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {generatingPlan
              ? "Building Today's Plan..."
              : todayPlan
              ? "Refresh Today's Suggestions"
              : "Generate Today's Study Plan"}
          </button>
        </div>

        {planError && (
          <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-800">{planError}</p>
        )}

        {todayPlan ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-[#faf9f6] p-3.5">
              <p className="text-sm font-bold text-[#14171f]">{todayPlan.plan.headline}</p>
              <p className="mt-1 text-xs leading-relaxed text-[#525866]">
                {todayPlan.plan.focus_summary}
              </p>
            </div>

            <div className="space-y-2">
              {todayPlan.plan.blocks.map((block, idx) => {
                const cat = CATEGORY_META[block.category] || {
                  label: block.category,
                  cls: "bg-slate-100 text-slate-700 border-slate-200",
                };
                return (
                  <div
                    key={idx}
                    className="flex flex-col gap-2 rounded-xl border border-[#e5e0d8] bg-white p-3.5 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#14171f] px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                          <Clock className="h-3 w-3" /> {block.time_window}
                        </span>
                        <span className="rounded-md bg-[#f2efe9] px-2 py-0.5 font-mono text-[11px] font-bold text-[#14171f]">
                          {block.course_code}
                        </span>
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${cat.cls}`}
                        >
                          {cat.label}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            block.priority === "critical"
                              ? "bg-rose-100 text-rose-800"
                              : block.priority === "high"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {block.priority}
                        </span>
                      </div>
                      <h4 className="mt-1.5 text-sm font-semibold text-[#14171f]">
                        {block.title}
                      </h4>
                      <p className="mt-0.5 text-xs text-[#525866]">{block.action}</p>
                    </div>
                    <span className="shrink-0 rounded-lg bg-[#faf9f6] px-2.5 py-1 font-mono text-xs font-semibold text-[#525866]">
                      {block.duration_minutes} min
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {todayPlan.plan.quick_drills.length > 0 && (
                <div className="rounded-xl border border-[#e5e0d8] bg-[#faf9f6] p-3.5 text-xs">
                  <p className="font-bold text-[#14171f]">Quick 10–15 Min Drills</p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#525866]">
                    {todayPlan.plan.quick_drills.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ul>
                </div>
              )}
              {todayPlan.plan.class_prep_notes.length > 0 && (
                <div className="rounded-xl border border-[#e5e0d8] bg-[#faf9f6] p-3.5 text-xs">
                  <p className="font-bold text-[#14171f]">Class & Lab Prep Notes</p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#525866]">
                    {todayPlan.plan.class_prep_notes.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-[#dcd6cc] bg-[#faf9f6] p-6 text-center text-xs text-[#525866]">
            Click <strong>Generate Today&apos;s Study Plan</strong> above to get an actionable schedule tailored to your routine, weak exam topics, mistakes, and pending labs.
          </p>
        )}
      </section>

      {/* ROUTINE UPLOADER (IMAGE OR PDF -> GEMINI 4 HYDROGEN) */}
      <form
        onSubmit={handleUploadRoutine}
        className="rounded-2xl border border-[#e5e0d8] bg-white p-5 shadow-xs space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#14171f]">
              Upload Weekly Routine (Image or PDF)
            </h3>
            <p className="text-xs text-[#525866]">
              Gemini 4 Hydrogen parses BUET routine tables and automatically links `CSE 105`, `CSE 106`, `CSE 107`, `CSE 108`, `MATH 143`, `CHEM 113`, `CHEM 118`, `ME 165`, `ME 174`.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setShowAdd((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-1.5 text-xs font-semibold text-[#14171f] hover:bg-[#f2efe9]"
          >
            <Plus className="h-3.5 w-3.5" /> Add Slot Manually
          </button>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#c8c0b4] bg-[#faf9f6] px-4 py-2.5 text-xs font-semibold text-[#14171f] hover:border-[#9b1c24] hover:bg-[#9b1c24]/5">
            <Upload className="h-4 w-4 text-[#9b1c24]" />
            <span className="truncate">
              {routineFile ? routineFile.name : "Choose Routine Screenshot / Photo / PDF..."}
            </span>
            <input
              type="file"
              accept=".pdf,image/*"
              className="hidden"
              onChange={(e) => setRoutineFile(e.target.files?.[0] || null)}
            />
          </label>

          <label className="inline-flex items-center gap-1.5 text-xs text-[#525866]">
            <input
              type="checkbox"
              checked={replaceExisting}
              onChange={(e) => setReplaceExisting(e.target.checked)}
              className="h-4 w-4 accent-[#9b1c24]"
            />
            Replace existing slots
          </label>

          <button
            type="submit"
            disabled={!routineFile || uploading}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#14171f] px-4 py-2.5 text-xs font-semibold text-white hover:bg-black disabled:opacity-45"
          >
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {uploading ? "Parsing Routine..." : "Parse Routine"}
          </button>
        </div>

        {uploadError && <p className="text-xs font-medium text-rose-700">{uploadError}</p>}
        {uploadFeedback && (
          <p className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800">
            <Check className="h-3.5 w-3.5" /> {uploadFeedback}
          </p>
        )}
      </form>

      {/* MANUAL ADD / EDIT SLOT FORM */}
      {showAdd && (
        <form
          onSubmit={handleSaveSlot}
          className="rounded-2xl border border-[#e5e0d8] bg-white p-4 shadow-xs space-y-3"
        >
          <p className="text-xs font-bold uppercase text-[#525866]">
            {editingId ? "Edit Routine Slot" : "Add Weekly Class Slot"}
          </p>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <select
              value={dayOfWeek}
              onChange={(e) => setDayOfWeek(e.target.value as DayOfWeek)}
              className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs"
            >
              {DAYS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <input
              type="time"
              required
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs"
            />
            <input
              type="time"
              required
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              list="term-course-codes"
              value={courseCodeRaw}
              onChange={(e) => setCourseCodeRaw(e.target.value)}
              placeholder="CSE 105"
              className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs"
            />
            <datalist id="term-course-codes">
              {courses.map((c) => (
                <option key={c.id} value={c.code}>
                  {c.title}
                </option>
              ))}
            </datalist>
            <select
              value={slotType}
              onChange={(e) => setSlotType(e.target.value as RoutineSlotType)}
              className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs"
            >
              <option value="lecture">Lecture</option>
              <option value="sessional">Sessional / Lab</option>
              <option value="tutorial">Tutorial</option>
              <option value="break">Break</option>
              <option value="other">Other</option>
            </select>
            <input
              type="text"
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              placeholder="Room (e.g. ECE 304)"
              className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs"
            />
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional teacher / section / alternate week note..."
              className="flex-1 rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-xs"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowAdd(false);
                  setEditingId(null);
                }}
                className="rounded-xl border border-[#dcd6cc] px-3 py-2 text-xs font-semibold text-[#525866]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#9b1c24] px-4 py-2 text-xs font-semibold text-white"
              >
                {editingId ? "Update Slot" : "Save Slot"}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* WEEKLY TIMETABLE GRID */}
      <div className="space-y-3">
        {slotsByDay.map(({ day, items }) => {
          const isToday = day === todayName;
          return (
            <div
              key={day}
              className={`overflow-hidden rounded-2xl border bg-white shadow-xs ${
                isToday ? "border-[#9b1c24]/40" : "border-[#e5e0d8]"
              }`}
            >
              <div
                className={`flex items-center justify-between border-b px-4 py-2.5 ${
                  isToday
                    ? "border-[#9b1c24]/20 bg-[#9b1c24]/5"
                    : "border-[#e5e0d8] bg-[#faf9f6]"
                }`}
              >
                <div className="flex items-center gap-2">
                  <CalendarDays
                    className={`h-3.5 w-3.5 ${isToday ? "text-[#9b1c24]" : "text-[#8c857b]"}`}
                  />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#14171f]">
                    {day}
                  </h4>
                  {isToday && (
                    <span className="rounded-full bg-[#9b1c24] px-2 py-0.5 text-[10px] font-bold text-white">
                      Today
                    </span>
                  )}
                </div>
                <span className="font-mono text-[11px] text-[#8c857b]">
                  {items.length} slots
                </span>
              </div>

              {items.length === 0 ? (
                <p className="px-4 py-3 text-xs text-[#8c857b]">No classes scheduled.</p>
              ) : (
                <div className="divide-y divide-[#efeae2]">
                  {items.map((slot) => (
                    <div
                      key={slot.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                        <span className="w-28 shrink-0 font-mono text-xs font-semibold text-[#525866]">
                          {slot.start_time} – {slot.end_time}
                        </span>
                        <span
                          className="rounded-md px-2 py-0.5 font-mono text-xs font-bold text-white"
                          style={{ backgroundColor: slot.course_color || "#14171f" }}
                        >
                          {slot.course_code_raw}
                        </span>
                        <span className="rounded-md bg-[#f2efe9] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#525866]">
                          {slot.slot_type}
                        </span>
                        {slot.course_title && (
                          <span className="truncate text-xs font-medium text-[#14171f]">
                            {slot.course_title}
                          </span>
                        )}
                        {slot.room && (
                          <span className="inline-flex items-center gap-0.5 text-xs text-[#525866]">
                            <MapPin className="h-3 w-3" /> {slot.room}
                          </span>
                        )}
                        {slot.notes && (
                          <span className="text-xs text-[#8c857b]">({slot.notes})</span>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEditSlot(slot)}
                          className="rounded-lg p-1.5 text-[#8c857b] hover:bg-[#f2efe9] hover:text-[#14171f]"
                          title="Edit slot"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSlot(slot.id)}
                          className="rounded-lg p-1.5 text-[#8c857b] hover:bg-rose-50 hover:text-rose-700"
                          title="Delete slot"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
