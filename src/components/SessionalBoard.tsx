"use client";

import React, { useState } from "react";
import { Calendar, CheckCircle2, Clock, FlaskConical, Plus, Trash2 } from "lucide-react";
import type { Course, SessionalItem, SessionalKind, SessionalStatus } from "@/lib/types";

interface SessionalBoardProps {
  items: SessionalItem[];
  courses: Course[];
  fixedCourseId?: number;
  onRefresh: () => void;
}

const KIND_LABELS: Record<SessionalKind, string> = {
  offline: "Offline Task",
  online: "Online Lab Test",
  lab_report: "Lab Report",
  project_milestone: "Project Milestone",
  problem_set: "Problem Set",
};

const STATUS_META: Record<SessionalStatus, { label: string; style: string }> = {
  todo: { label: "To Do", style: "bg-slate-100 text-slate-700 border-slate-200" },
  in_progress: { label: "In Progress", style: "bg-amber-50 text-amber-800 border-amber-200" },
  submitted: { label: "Submitted", style: "bg-sky-50 text-sky-800 border-sky-200" },
  graded: { label: "Graded", style: "bg-emerald-50 text-emerald-800 border-emerald-200" },
};

function getDaysBadge(dueDate: string | null, status: SessionalStatus) {
  if (!dueDate || status === "submitted" || status === "graded") return null;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const target = new Date(dueDate + "T00:00:00");
  const diffDays = Math.round((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) {
    return { text: `${Math.abs(diffDays)}d overdue`, cls: "bg-rose-100 text-rose-800" };
  }
  if (diffDays === 0) {
    return { text: "Due today", cls: "bg-rose-100 text-rose-800" };
  }
  if (diffDays <= 3) {
    return { text: `Due in ${diffDays}d`, cls: "bg-amber-100 text-amber-800" };
  }
  return { text: `In ${diffDays}d`, cls: "bg-slate-100 text-slate-600" };
}

export function SessionalBoard({
  items,
  courses,
  fixedCourseId,
  onRefresh,
}: SessionalBoardProps) {
  const sessionalCourses = courses.filter((c) => c.type === "sessional");
  const defaultCourseId = fixedCourseId || sessionalCourses[0]?.id || courses[0]?.id || 0;

  const [showAdd, setShowAdd] = useState(false);
  const [courseId, setCourseId] = useState<number>(defaultCourseId);
  const [kind, setKind] = useState<SessionalKind>("offline");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [weightMarks, setWeightMarks] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "done">("all");

  const filteredItems = items.filter((item) => {
    if (statusFilter === "active") return item.status === "todo" || item.status === "in_progress";
    if (statusFilter === "done") return item.status === "submitted" || item.status === "graded";
    return true;
  });

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !(fixedCourseId || courseId)) return;
    await fetch("/api/sessionals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        course_id: fixedCourseId || courseId,
        kind,
        title: title.trim(),
        description: description.trim(),
        due_date: dueDate || null,
        weight_marks: weightMarks ? Number(weightMarks) : null,
      }),
    });
    setTitle("");
    setDescription("");
    setDueDate("");
    setWeightMarks("");
    setShowAdd(false);
    onRefresh();
  }

  async function updateStatus(id: number, status: SessionalStatus) {
    await fetch(`/api/sessionals/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    onRefresh();
  }

  async function toggleChecklist(
    item: SessionalItem,
    field:
      | "edge_cases_tested"
      | "complexity_analyzed"
      | "output_verified"
      | "viva_walkthrough_done"
  ) {
    const nextVal = item[field] ? 0 : 1;
    await fetch(`/api/sessionals/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [field]: nextVal }),
    });
    onRefresh();
  }

  async function deleteItem(id: number) {
    await fetch(`/api/sessionals/${id}`, { method: "DELETE" });
    onRefresh();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 rounded-xl border border-[#e5e0d8] bg-white p-1">
          {[
            { id: "all", label: `All (${items.length})` },
            {
              id: "active",
              label: `Pending (${items.filter((i) => i.status === "todo" || i.status === "in_progress").length})`,
            },
            {
              id: "done",
              label: `Completed (${items.filter((i) => i.status === "submitted" || i.status === "graded").length})`,
            },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => setStatusFilter(f.id as typeof statusFilter)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                statusFilter === f.id
                  ? "bg-[#14171f] text-white"
                  : "text-[#525866] hover:bg-[#f2efe9]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <button
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#78131a]"
        >
          <Plus className="h-3.5 w-3.5" /> Add Lab / Offline / Milestone
        </button>
      </div>

      {showAdd && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-[#e5e0d8] bg-white p-4 shadow-xs space-y-3"
        >
          <div className="grid gap-3 sm:grid-cols-4">
            {!fixedCourseId && (
              <select
                value={courseId}
                onChange={(e) => setCourseId(Number(e.target.value))}
                className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-sm focus:border-[#9b1c24] focus:bg-white focus:outline-none"
              >
                {(sessionalCourses.length > 0 ? sessionalCourses : courses).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </select>
            )}
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as SessionalKind)}
              className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-sm focus:border-[#9b1c24] focus:bg-white focus:outline-none"
            >
              {Object.entries(KIND_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-sm focus:border-[#9b1c24] focus:bg-white focus:outline-none"
            />
            <input
              type="number"
              placeholder="Weight (marks)"
              value={weightMarks}
              onChange={(e) => setWeightMarks(e.target.value)}
              className="rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-sm focus:border-[#9b1c24] focus:bg-white focus:outline-none"
            />
          </div>

          <input
            type="text"
            required
            placeholder="Title (e.g. Offline 3: Binary Search Tree Implementation / OOP Project Socket Prototype)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-sm focus:border-[#9b1c24] focus:bg-white focus:outline-none"
          />

          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              placeholder="Deliverables, spec notes, or lab room details..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="flex-1 rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-3 py-2 text-sm focus:border-[#9b1c24] focus:bg-white focus:outline-none"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="rounded-xl border border-[#dcd6cc] px-3 py-2 text-xs font-semibold text-[#525866]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#14171f] px-4 py-2 text-xs font-semibold text-white"
              >
                Add Task
              </button>
            </div>
          </div>
        </form>
      )}

      {filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#dcd6cc] bg-white p-10 text-center">
          <FlaskConical className="mx-auto h-7 w-7 text-[#b8b0a2]" />
          <p className="mt-2 text-sm font-semibold text-[#14171f]">
            No sessional tasks logged yet
          </p>
          <p className="mt-1 text-xs text-[#525866]">
            Track CSE 106 offlines, CSE 108 OOP project milestones, ME 174 plates, and CHEM 118 reports here.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredItems.map((item) => {
            const countdown = getDaysBadge(item.due_date, item.status);
            return (
              <div
                key={item.id}
                className="flex flex-col gap-3 rounded-2xl border border-[#e5e0d8] bg-white p-4 shadow-xs transition hover:border-[#cfc8bc] sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {!fixedCourseId && item.course_code && (
                      <span
                        className="rounded-md px-2 py-0.5 font-mono text-[11px] font-bold text-white"
                        style={{ backgroundColor: item.course_color || "#9b1c24" }}
                      >
                        {item.course_code}
                      </span>
                    )}
                    <span className="rounded-md bg-[#f2efe9] px-2 py-0.5 text-[11px] font-semibold text-[#525866]">
                      {KIND_LABELS[item.kind]}
                    </span>
                    {countdown && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${countdown.cls}`}
                      >
                        <Clock className="h-3 w-3" /> {countdown.text}
                      </span>
                    )}
                    {item.weight_marks && (
                      <span className="font-mono text-[11px] text-[#8c857b]">
                        {item.weight_marks} marks
                      </span>
                    )}
                  </div>
                  <h4
                    className={`mt-1.5 text-sm font-semibold ${
                      item.status === "submitted" || item.status === "graded"
                        ? "text-[#8c857b] line-through"
                        : "text-[#14171f]"
                    }`}
                  >
                    {item.title}
                  </h4>
                  {item.description && (
                    <p className="mt-0.5 text-xs text-[#525866]">{item.description}</p>
                  )}
                  {item.due_date && (
                    <div className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-[#8c857b]">
                      <Calendar className="h-3 w-3" /> Due {item.due_date}
                    </div>
                  )}

                  {/* Per-Experiment Lab Viva / Code Readiness Checklist */}
                  {(() => {
                    const checks: Array<{
                      field:
                        | "edge_cases_tested"
                        | "complexity_analyzed"
                        | "output_verified"
                        | "viva_walkthrough_done";
                      label: string;
                      done: boolean;
                    }> = [
                      {
                        field: "edge_cases_tested",
                        label: "Edge Cases Tested",
                        done: Boolean(item.edge_cases_tested),
                      },
                      {
                        field: "complexity_analyzed",
                        label: "Complexity Analyzed",
                        done: Boolean(item.complexity_analyzed),
                      },
                      {
                        field: "output_verified",
                        label: "Output Verified",
                        done: Boolean(item.output_verified),
                      },
                      {
                        field: "viva_walkthrough_done",
                        label: "Viva Walkthrough Done",
                        done: Boolean(item.viva_walkthrough_done),
                      },
                    ];
                    const readyCount = checks.filter((c) => c.done).length;
                    return (
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                            readyCount === 4
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-[#f2efe9] text-[#525866]"
                          }`}
                        >
                          Lab Checklist {readyCount}/4
                        </span>
                        {checks.map((c) => (
                          <button
                            key={c.field}
                            type="button"
                            onClick={() => toggleChecklist(item, c.field)}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-semibold transition ${
                              c.done
                                ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                : "border-[#e5e0d8] bg-[#faf9f6] text-[#525866] hover:border-[#9b1c24]/40"
                            }`}
                          >
                            <span>{c.done ? "✓" : "○"}</span>
                            {c.label}
                          </button>
                        ))}
                      </div>
                    );
                  })()}
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={item.status}
                    onChange={(e) => updateStatus(item.id, e.target.value as SessionalStatus)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-semibold focus:outline-none ${STATUS_META[item.status].style}`}
                  >
                    <option value="todo">To Do</option>
                    <option value="in_progress">In Progress</option>
                    <option value="submitted">Submitted</option>
                    <option value="graded">Graded</option>
                  </select>

                  {item.status !== "submitted" && item.status !== "graded" && (
                    <button
                      onClick={() => updateStatus(item.id, "submitted")}
                      title="Mark Submitted"
                      className="rounded-xl border border-emerald-200 bg-emerald-50 p-1.5 text-emerald-700 hover:bg-emerald-100"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                    </button>
                  )}

                  <button
                    onClick={() => deleteItem(item.id)}
                    title="Delete task"
                    className="rounded-xl p-1.5 text-[#8c857b] hover:bg-rose-50 hover:text-rose-700"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
