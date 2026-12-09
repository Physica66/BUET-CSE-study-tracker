import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { runDailyStudySuggestions, toGeminiErrorResponse } from "@/lib/gemini";
import type { RoutineSlot, SessionalItem } from "@/lib/types";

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

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    let body: { planDate?: string; dayOfWeek?: string; currentTime?: string } = {};
    try {
      body = await req.json();
    } catch {
      // Optional body
    }

    const now = new Date();
    const planDate = body.planDate || now.toLocaleDateString("en-CA");
    const dayOfWeek = body.dayOfWeek || DAY_NAMES[now.getDay()];
    const currentTime =
      body.currentTime ||
      `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

    const activeTerm = db
      .prepare("SELECT id FROM terms WHERE is_active = 1 LIMIT 1")
      .get() as { id: number } | undefined;

    if (!activeTerm) {
      return NextResponse.json({ error: "No active term found" }, { status: 400 });
    }

    const todaySlots = db
      .prepare(
        `SELECT r.*, c.title AS course_title, c.color AS course_color
         FROM routine_slots r
         LEFT JOIN courses c ON c.id = r.course_id
         WHERE r.term_id = ? AND r.day_of_week = ?
           AND COALESCE(r.source_scope, 'current_batch') = 'current_batch'
         ORDER BY r.start_time ASC`
      )
      .all(activeTerm.id, dayOfWeek) as unknown as RoutineSlot[];

    const rawTopicStats = db
      .prepare(
        `SELECT
           c.code AS course_code,
           t.title AS topic_title,
           (t.stage_slide_reviewed + t.stage_note_added + t.stage_qbank_solved + t.stage_revision_ready) AS stages_done,
           COALESCE((SELECT SUM(q.marks) FROM questions q WHERE q.topic_id = t.id AND q.status != 'solved'), 0) AS unsolved_marks,
           (SELECT fc.score FROM feynman_checks fc WHERE fc.topic_id = t.id ORDER BY fc.id DESC LIMIT 1) AS feynman_score,
           (SELECT COUNT(*) FROM recall_cards rc WHERE rc.topic_id = t.id AND rc.next_review_at <= datetime('now')) AS due_recall_count
         FROM topics t
         JOIN courses c ON c.id = t.course_id
         WHERE c.term_id = ?
         ORDER BY unsolved_marks DESC, due_recall_count DESC, stages_done ASC
         LIMIT 20`
      )
      .all(activeTerm.id) as Array<{
      course_code: string;
      topic_title: string;
      stages_done: number;
      unsolved_marks: number;
      feynman_score: number | null;
      due_recall_count: number;
    }>;

    const activeMistakes = db
      .prepare(
        `SELECT c.code AS course_code, m.source_label, m.mistake_type, m.what_went_wrong, m.prevention_rule
         FROM mistake_graveyard m
         JOIN courses c ON c.id = m.course_id
         WHERE c.term_id = ? AND m.status = 'active'
         ORDER BY COALESCE(m.next_review_at, m.created_at) ASC
         LIMIT 12`
      )
      .all(activeTerm.id) as Array<{
      course_code: string;
      source_label: string;
      mistake_type: string;
      what_went_wrong: string;
      prevention_rule: string;
    }>;

    const pendingSessionals = db
      .prepare(
        `SELECT s.*, c.code AS course_code, c.title AS course_title, c.color AS course_color
         FROM sessional_items s
         JOIN courses c ON c.id = s.course_id
         WHERE c.term_id = ? AND s.status IN ('todo', 'in_progress')
         ORDER BY CASE WHEN s.due_date IS NULL THEN 1 ELSE 0 END, s.due_date ASC
         LIMIT 12`
      )
      .all(activeTerm.id) as unknown as SessionalItem[];

    const plan = await runDailyStudySuggestions({
      planDate,
      dayOfWeek,
      currentTime,
      todaySlots,
      highRoiTopics: rawTopicStats,
      activeMistakes,
      pendingSessionals,
    });

    db.prepare(
      `INSERT INTO daily_study_plans (plan_date, day_of_week, plan_json, updated_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(plan_date) DO UPDATE SET
         day_of_week = excluded.day_of_week,
         plan_json = excluded.plan_json,
         updated_at = datetime('now')`
    ).run(planDate, dayOfWeek, JSON.stringify(plan));

    const saved = db
      .prepare("SELECT * FROM daily_study_plans WHERE plan_date = ?")
      .get(planDate) as {
      id: number;
      plan_date: string;
      day_of_week: string;
      plan_json: string;
      created_at: string;
      updated_at: string;
    };

    return NextResponse.json({
      todayPlan: {
        id: saved.id,
        plan_date: saved.plan_date,
        day_of_week: saved.day_of_week,
        plan,
        created_at: saved.created_at,
        updated_at: saved.updated_at,
      },
    });
  } catch (err) {
    console.error("POST /api/routine/daily-suggestions error:", err);
    return toGeminiErrorResponse(err, "Failed to generate daily suggestions");
  }
}
