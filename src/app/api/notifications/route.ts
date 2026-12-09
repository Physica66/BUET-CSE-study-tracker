import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import type { AppNotification, RoutineSlot, SessionalItem } from "@/lib/types";

export const dynamic = "force-dynamic";

const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function toMins(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export async function GET() {
  try {
    const db = getDb();
    const now = new Date();
    const todayDate = now.toLocaleDateString("en-CA");
    const dayOfWeek = DAY_NAMES[now.getDay()];
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const nowIso = now.toISOString();
    const nowSqliteUtc = nowIso.replace("T", " ").slice(0, 19);

    const activeTerm = db
      .prepare("SELECT id FROM terms WHERE is_active = 1 LIMIT 1")
      .get() as { id: number } | undefined;

    if (!activeTerm) {
      return NextResponse.json({ notifications: [], snoozedCount: 0 });
    }

    const snoozes = new Map<string, string>();
    const snoozeRows = db
      .prepare("SELECT alert_key, snoozed_until FROM notification_snoozes WHERE snoozed_until > ?")
      .all(nowIso) as Array<{ alert_key: string; snoozed_until: string }>;
    for (const r of snoozeRows) snoozes.set(r.alert_key, r.snoozed_until);

    const alerts: AppNotification[] = [];

    // 1. Today's routine slots (strictly current_batch live / upcoming class or lab)
    const todaySlots = db
      .prepare(
        `SELECT r.*, c.title AS course_title, c.color AS course_color
         FROM routine_slots r
         LEFT JOIN courses c ON c.id = r.course_id
         WHERE r.term_id = ? AND r.day_of_week = ? AND r.slot_type != 'break'
           AND COALESCE(r.source_scope, 'current_batch') = 'current_batch'
         ORDER BY r.start_time ASC`
      )
      .all(activeTerm.id, dayOfWeek) as unknown as RoutineSlot[];

    for (const s of todaySlots) {
      const startM = toMins(s.start_time);
      const endM = toMins(s.end_time);
      if (nowMins >= startM && nowMins < endM) {
        alerts.push({
          key: `routine-now-${s.id}-${todayDate}`,
          severity: "info",
          category: "routine",
          title: `In ${s.slot_type === "sessional" ? "Lab" : "Class"} Now: ${s.course_code_raw}`,
          detail: `${s.start_time}–${s.end_time}${s.room ? ` · Room ${s.room}` : ""}`,
          course_id: s.course_id,
          target_view: s.course_id ? "course" : "routine",
          target_tab: "syllabus",
        });
      } else if (startM > nowMins && startM - nowMins <= 90) {
        alerts.push({
          key: `routine-next-${s.id}-${todayDate}`,
          severity: "warning",
          category: "routine",
          title: `Upcoming ${s.course_code_raw} in ${startM - nowMins}m`,
          detail: `Starts at ${s.start_time}${s.room ? ` in ${s.room}` : ""}`,
          course_id: s.course_id,
          target_view: s.course_id ? "course" : "routine",
          target_tab: "syllabus",
        });
      }
    }

    // 2. Upcoming / Overdue Sessional Lab Reports, Offlines, Onlines
    const pendingLabs = db
      .prepare(
        `SELECT s.*, c.code AS course_code
         FROM sessional_items s
         JOIN courses c ON c.id = s.course_id
         WHERE c.term_id = ? AND s.status IN ('todo', 'in_progress') AND s.due_date IS NOT NULL
         ORDER BY s.due_date ASC
         LIMIT 5`
      )
      .all(activeTerm.id) as unknown as SessionalItem[];

    const todayZero = new Date(todayDate + "T00:00:00").getTime();
    for (const lab of pendingLabs) {
      if (!lab.due_date) continue;
      const dueMs = new Date(lab.due_date + "T00:00:00").getTime();
      const diffDays = Math.round((dueMs - todayZero) / (1000 * 60 * 60 * 24));
      if (diffDays <= 3) {
        alerts.push({
          key: `lab-due-${lab.id}`,
          severity: diffDays <= 0 ? "urgent" : "warning",
          category: "deadline",
          title:
            diffDays < 0
              ? `Overdue (${Math.abs(diffDays)}d): ${lab.course_code} ${lab.title}`
              : diffDays === 0
              ? `Due Today: ${lab.course_code} ${lab.title}`
              : `Due in ${diffDays}d: ${lab.course_code} ${lab.title}`,
          detail: `${lab.kind.replace("_", " ")} · Target ${lab.due_date}`,
          course_id: lab.course_id,
          target_view: "course",
          target_tab: "sessionals",
        });
      }
    }

    // 3. Overdue Mistake Graveyard items
    const overdueMistakes = db
      .prepare(
        `SELECT m.course_id, c.code AS course_code, COUNT(*) AS cnt
         FROM mistake_graveyard m
         JOIN courses c ON c.id = m.course_id
         WHERE c.term_id = ? AND m.status = 'active' AND COALESCE(m.next_review_at, m.created_at) <= ?
         GROUP BY m.course_id
         ORDER BY cnt DESC
         LIMIT 3`
      )
      .all(activeTerm.id, nowSqliteUtc) as Array<{
      course_id: number;
      course_code: string;
      cnt: number;
    }>;

    for (const om of overdueMistakes) {
      alerts.push({
        key: `mistake-overdue-${om.course_id}-${todayDate}`,
        severity: "urgent",
        category: "mistake",
        title: `${om.cnt} Overdue Mistake${om.cnt > 1 ? "s" : ""} in ${om.course_code}`,
        detail: "Review your Mistake Graveyard before it shows up in a CT or Term Final.",
        course_id: om.course_id,
        target_view: "course",
        target_tab: "triage",
      });
    }

    // 4. Confident-but-Incorrect Calibration Alerts
    const calTraps = db
      .prepare(
        `SELECT l.course_id, c.code AS course_code, COUNT(*) AS cnt
         FROM question_solve_logs l
         JOIN courses c ON c.id = l.course_id
         WHERE c.term_id = ? AND l.confidence = 'confident' AND l.outcome IN ('hint', 'stuck')
         GROUP BY l.course_id
         ORDER BY cnt DESC
         LIMIT 2`
      )
      .all(activeTerm.id) as Array<{ course_id: number; course_code: string; cnt: number }>;

    for (const ct of calTraps) {
      alerts.push({
        key: `calibration-trap-${ct.course_id}`,
        severity: "warning",
        category: "calibration",
        title: `Calibration Trap: ${ct.cnt} "Confident but Wrong" in ${ct.course_code}`,
        detail: "High-risk false confidence detected — triage these questions immediately.",
        course_id: ct.course_id,
        target_view: "course",
        target_tab: "triage",
      });
    }

    // 5. Today's Study Progress (Top 3 Focus Pins + Due Recall Cards)
    const pins = db
      .prepare("SELECT completed FROM today_focus_pins WHERE plan_date = ?")
      .all(todayDate) as Array<{ completed: number }>;
    const dueRecall = (
      db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM recall_cards rc
           JOIN courses c ON c.id = rc.course_id
           WHERE c.term_id = ? AND rc.next_review_at <= ?`
        )
        .get(activeTerm.id, nowSqliteUtc) as { cnt: number }
    ).cnt;

    if (pins.length > 0) {
      const done = pins.filter((p) => p.completed === 1).length;
      alerts.push({
        key: `focus-progress-${todayDate}`,
        severity: done === pins.length ? "success" : "info",
        category: "progress",
        title:
          done === pins.length
            ? `Today's Top ${pins.length} Complete! (${done}/${pins.length})`
            : `Today's Top 3 Progress: ${done}/${pins.length} completed`,
        detail:
          dueRecall > 0
            ? `${dueRecall} active-recall cards due across ${dayOfWeek}.`
            : "Stay locked onto your top priorities.",
        target_view: "overview",
      });
    } else if (dueRecall > 0) {
      alerts.push({
        key: `recall-due-${todayDate}`,
        severity: "info",
        category: "progress",
        title: `${dueRecall} Active-Recall Cards Due Today`,
        detail: "Pin Today's Top 3 on your dashboard and clear due flashcards.",
        target_view: "overview",
      });
    }

    const visible = alerts.filter((a) => !snoozes.has(a.key));
    return NextResponse.json({
      notifications: visible,
      snoozedCount: alerts.length - visible.length,
    });
  } catch (err) {
    console.error("GET /api/notifications error:", err);
    return NextResponse.json({ error: "Failed to build notifications" }, { status: 500 });
  }
}
