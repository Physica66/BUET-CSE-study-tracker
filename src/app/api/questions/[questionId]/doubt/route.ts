import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { runAnimeDoubtSolverTurn, toGeminiErrorResponse } from "@/lib/gemini";
import type {
  AnimePersona,
  Course,
  Material,
  QuestionDoubtMessage,
  TermFinalQuestion,
} from "@/lib/types";

export const dynamic = "force-dynamic";

function parseThread(row: {
  id: number;
  question_id: number;
  course_id: number;
  persona: AnimePersona;
  status: "open" | "resolved";
  messages_json: string;
  resolved_at: string | null;
  updated_at: string;
}) {
  return {
    id: row.id,
    question_id: row.question_id,
    course_id: row.course_id,
    persona: row.persona,
    status: row.status,
    messages: JSON.parse(row.messages_json || "[]") as QuestionDoubtMessage[],
    resolved_at: row.resolved_at,
    updated_at: row.updated_at,
  };
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ questionId: string }> }
) {
  try {
    const { questionId } = await context.params;
    const db = getDb();
    const row = db
      .prepare("SELECT * FROM question_doubts WHERE question_id = ?")
      .get(Number(questionId)) as Parameters<typeof parseThread>[0] | undefined;

    return NextResponse.json({ thread: row ? parseThread(row) : null });
  } catch (err) {
    console.error("GET /api/questions/[questionId]/doubt error:", err);
    return NextResponse.json({ error: "Failed to load doubt thread" }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ questionId: string }> }
) {
  try {
    const { questionId } = await context.params;
    const qid = Number(questionId);
    const db = getDb();
    const body = await req.json();

    const doubtText = String(body.message || "").trim();
    const persona: AnimePersona = body.persona === "female" ? "female" : "male";
    if (!doubtText) {
      return NextResponse.json({ error: "message is required" }, { status: 400 });
    }

    const question = db
      .prepare("SELECT * FROM questions WHERE id = ?")
      .get(qid) as unknown as TermFinalQuestion | undefined;
    if (!question) {
      return NextResponse.json({ error: "Question not found" }, { status: 404 });
    }

    const course = db
      .prepare("SELECT * FROM courses WHERE id = ?")
      .get(question.course_id) as unknown as Course;

    const existing = db
      .prepare("SELECT * FROM question_doubts WHERE question_id = ?")
      .get(qid) as Parameters<typeof parseThread>[0] | undefined;

    const history: QuestionDoubtMessage[] = existing
      ? (JSON.parse(existing.messages_json || "[]") as QuestionDoubtMessage[])
      : [];

    const selectedMatIds: number[] = Array.isArray(body.selected_material_ids)
      ? body.selected_material_ids.map(Number).filter(Boolean).slice(0, 4)
      : [];

    const selectedMaterials: Material[] = [];
    for (const mid of selectedMatIds) {
      const m = db
        .prepare("SELECT * FROM materials WHERE id = ? AND course_id = ?")
        .get(mid, question.course_id) as unknown as Material | undefined;
      if (m) selectedMaterials.push(m);
    }

    const resourceContextDigest =
      selectedMaterials.length > 0
        ? selectedMaterials
            .map(
              (m) =>
                `- [${m.source_scope === "senior_archive" ? "Senior Archive" : "Current Batch"}${
                  m.instructor_tag ? ` · ${m.instructor_tag}` : ""
                }] ${m.title}${m.ai_summary ? `: ${m.ai_summary}` : ""}`
            )
            .join("\n")
        : "";

    const combinedSolutionContext = [
      question.tables_md ? `Question Table Data:\n${question.tables_md}` : "",
      question.figure_description
        ? `Question Figure / Diagram Description:\n${question.figure_description}`
        : "",
      question.figure_diagram
        ? `Question Diagram Schematic:\n${question.figure_diagram}`
        : "",
      question.step_by_step_solution_md || question.solution_notes || "",
      resourceContextDigest ? `\nSelected Reference Resources:\n${resourceContextDigest}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    const aiTurn = await runAnimeDoubtSolverTurn({
      course,
      question,
      cachedSolution: combinedSolutionContext,
      persona,
      history,
      studentDoubt: doubtText,
    });

    const now = new Date().toISOString();
    const nextMessages: QuestionDoubtMessage[] = [
      ...history,
      { role: "user", content: doubtText, created_at: now },
      {
        role: "assistant",
        content: aiTurn.reply,
        expression: aiTurn.expression,
        model_used: aiTurn.model_used,
        fallback_used: aiTurn.fallback_used,
        created_at: now,
      },
    ];

    db.prepare(
      `INSERT INTO question_doubts (question_id, course_id, persona, status, messages_json, resolved_at, updated_at)
       VALUES (?, ?, ?, 'open', ?, NULL, datetime('now'))
       ON CONFLICT(question_id) DO UPDATE SET
         persona = excluded.persona,
         status = 'open',
         messages_json = excluded.messages_json,
         resolved_at = NULL,
         updated_at = datetime('now')`
    ).run(qid, question.course_id, persona, JSON.stringify(nextMessages));

    const updated = db
      .prepare("SELECT * FROM question_doubts WHERE question_id = ?")
      .get(qid) as Parameters<typeof parseThread>[0];

    return NextResponse.json({
      thread: parseThread(updated),
      latestExpression: aiTurn.expression,
      model_used: aiTurn.model_used,
      fallback_used: aiTurn.fallback_used,
    });
  } catch (err) {
    console.error("POST /api/questions/[questionId]/doubt error:", err);
    return toGeminiErrorResponse(err, "Doubt solver failed");
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ questionId: string }> }
) {
  try {
    const { questionId } = await context.params;
    const qid = Number(questionId);
    const db = getDb();
    const body = await req.json();

    const existing = db
      .prepare("SELECT * FROM question_doubts WHERE question_id = ?")
      .get(qid) as Parameters<typeof parseThread>[0] | undefined;

    if (!existing) {
      return NextResponse.json({ ok: true, thread: null });
    }

    if (body.action === "concept_clear") {
      db.prepare(
        `UPDATE question_doubts
         SET status = 'resolved', resolved_at = datetime('now'), updated_at = datetime('now')
         WHERE question_id = ?`
      ).run(qid);
    } else if (body.action === "reopen") {
      db.prepare(
        `UPDATE question_doubts
         SET status = 'open', resolved_at = NULL, updated_at = datetime('now')
         WHERE question_id = ?`
      ).run(qid);
    } else if (body.persona === "male" || body.persona === "female") {
      db.prepare(
        `UPDATE question_doubts SET persona = ?, updated_at = datetime('now') WHERE question_id = ?`
      ).run(body.persona, qid);
    }

    const updated = db
      .prepare("SELECT * FROM question_doubts WHERE question_id = ?")
      .get(qid) as Parameters<typeof parseThread>[0];

    return NextResponse.json({ ok: true, thread: parseThread(updated) });
  } catch (err) {
    console.error("PATCH /api/questions/[questionId]/doubt error:", err);
    return NextResponse.json({ error: "Failed to update doubt thread" }, { status: 500 });
  }
}
