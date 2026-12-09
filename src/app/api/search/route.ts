import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import type { GlobalSearchResult } from "@/lib/types";

export const dynamic = "force-dynamic";

function makeSnippet(text: string, q: string): string {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const idx = clean.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return clean.slice(0, 110);
  const start = Math.max(0, idx - 35);
  return (start > 0 ? "…" : "") + clean.slice(start, start + 115) + (start + 115 < clean.length ? "…" : "");
}

export async function GET(req: NextRequest) {
  try {
    const q = String(req.nextUrl.searchParams.get("q") || "").trim();
    if (q.length < 2) {
      return NextResponse.json({ results: [] });
    }

    const db = getDb();
    const like = `%${q}%`;
    const results: GlobalSearchResult[] = [];

    // 1. Syllabus Topics & YouTube Summary Notes
    const topics = db
      .prepare(
        `SELECT t.id, t.course_id, t.title, t.description, t.notes_md, t.youtube_summary_notes, t.module_group, c.code AS course_code
         FROM topics t
         JOIN courses c ON c.id = t.course_id
         WHERE t.title LIKE ? OR t.description LIKE ? OR t.notes_md LIKE ? OR t.youtube_summary_notes LIKE ?
         LIMIT 8`
      )
      .all(like, like, like, like) as Array<{
      id: number;
      course_id: number;
      title: string;
      description: string;
      notes_md: string;
      youtube_summary_notes: string;
      module_group: string;
      course_code: string;
    }>;
    for (const t of topics) {
      results.push({
        id: `topic-${t.id}`,
        category: "topic",
        title: t.title,
        snippet: makeSnippet(
          t.youtube_summary_notes || t.notes_md || t.description,
          q
        ),
        course_id: t.course_id,
        course_code: t.course_code,
        target_tab: "syllabus",
        meta: t.module_group,
      });
    }

    // 2. Uploaded Materials & AI Summaries
    const mats = db
      .prepare(
        `SELECT m.id, m.course_id, m.title, m.kind, m.lecture_number, m.ai_summary, c.code AS course_code
         FROM materials m
         JOIN courses c ON c.id = m.course_id
         WHERE m.title LIKE ? OR COALESCE(m.ai_summary, '') LIKE ? OR COALESCE(m.lecture_number, '') LIKE ?
         LIMIT 6`
      )
      .all(like, like, like) as Array<{
      id: number;
      course_id: number;
      title: string;
      kind: string;
      lecture_number: string | null;
      ai_summary: string | null;
      course_code: string;
    }>;
    for (const m of mats) {
      results.push({
        id: `mat-${m.id}`,
        category: "material",
        title: m.title,
        snippet: makeSnippet(m.ai_summary || `${m.kind} ${m.lecture_number || ""}`, q),
        course_id: m.course_id,
        course_code: m.course_code,
        target_tab: "vault",
        meta: m.lecture_number || m.kind,
      });
    }

    // 3. YouTube Classes & Playlists
    const yts = db
      .prepare(
        `SELECT y.id, y.course_id, y.title, y.channel_name, y.playlist_title, y.student_notes, c.code AS course_code
         FROM topic_youtube_classes y
         JOIN courses c ON c.id = y.course_id
         WHERE y.title LIKE ? OR COALESCE(y.channel_name, '') LIKE ? OR COALESCE(y.playlist_title, '') LIKE ? OR y.student_notes LIKE ?
         LIMIT 6`
      )
      .all(like, like, like, like) as Array<{
      id: number;
      course_id: number;
      title: string;
      channel_name: string | null;
      playlist_title: string | null;
      student_notes: string;
      course_code: string;
    }>;
    for (const y of yts) {
      results.push({
        id: `yt-${y.id}`,
        category: "youtube",
        title: y.title,
        snippet: makeSnippet(y.student_notes || y.playlist_title || y.channel_name || "", q),
        course_id: y.course_id,
        course_code: y.course_code,
        target_tab: "syllabus",
        meta: y.channel_name || "YouTube",
      });
    }

    // 4. Formula Vault
    const forms = db
      .prepare(
        `SELECT f.id, f.course_id, f.title, f.formula_latex, f.conditions_or_notes, c.code AS course_code
         FROM topic_formulas f
         JOIN courses c ON c.id = f.course_id
         WHERE f.title LIKE ? OR f.formula_latex LIKE ? OR f.conditions_or_notes LIKE ?
         LIMIT 6`
      )
      .all(like, like, like) as Array<{
      id: number;
      course_id: number;
      title: string;
      formula_latex: string;
      conditions_or_notes: string;
      course_code: string;
    }>;
    for (const f of forms) {
      results.push({
        id: `form-${f.id}`,
        category: "formula",
        title: f.title,
        snippet: `${f.formula_latex}${f.conditions_or_notes ? ` — ${f.conditions_or_notes}` : ""}`.slice(0, 120),
        course_id: f.course_id,
        course_code: f.course_code,
        target_tab: "syllabus",
        meta: "Formula",
      });
    }

    // 5. Term Final / CT / Lab Quiz Questions
    const qs = db
      .prepare(
        `SELECT q.id, q.course_id, q.year, q.eval_type, q.question_part, q.marks, q.statement, q.solution_notes, q.step_by_step_solution_md, c.code AS course_code
         FROM questions q
         JOIN courses c ON c.id = q.course_id
         WHERE q.statement LIKE ? OR q.question_part LIKE ? OR q.solution_notes LIKE ? OR q.step_by_step_solution_md LIKE ?
         LIMIT 8`
      )
      .all(like, like, like, like) as Array<{
      id: number;
      course_id: number;
      year: number;
      eval_type: string;
      question_part: string;
      marks: number;
      statement: string;
      solution_notes: string;
      step_by_step_solution_md: string;
      course_code: string;
    }>;
    for (const item of qs) {
      results.push({
        id: `q-${item.id}`,
        category: "question",
        title: `${item.year} ${item.question_part} (${item.marks}m)`,
        snippet: makeSnippet(item.statement, q),
        course_id: item.course_id,
        course_code: item.course_code,
        target_tab: "qbank",
        meta: (item.eval_type || "term_final").replace("_", " ").toUpperCase(),
      });
    }

    // 6. Post-Eval Debrief Logs
    const debriefs = db
      .prepare(
        `SELECT d.id, d.course_id, d.eval_type, d.title, d.surprises, d.time_traps, d.followup_topics, d.action_plan, c.code AS course_code
         FROM post_eval_debriefs d
         JOIN courses c ON c.id = d.course_id
         WHERE d.title LIKE ? OR d.surprises LIKE ? OR d.time_traps LIKE ? OR d.followup_topics LIKE ? OR d.action_plan LIKE ?
         LIMIT 5`
      )
      .all(like, like, like, like, like) as Array<{
      id: number;
      course_id: number;
      eval_type: string;
      title: string;
      surprises: string;
      time_traps: string;
      followup_topics: string;
      action_plan: string;
      course_code: string;
    }>;
    for (const d of debriefs) {
      results.push({
        id: `debrief-${d.id}`,
        category: "debrief",
        title: d.title,
        snippet: makeSnippet(d.surprises || d.time_traps || d.followup_topics || d.action_plan, q),
        course_id: d.course_id,
        course_code: d.course_code,
        target_tab: "triage",
        meta: d.eval_type.toUpperCase(),
      });
    }

    return NextResponse.json({ results });
  } catch (err) {
    console.error("GET /api/search error:", err);
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}
