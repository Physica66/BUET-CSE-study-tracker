import { NextRequest, NextResponse } from "next/server";
import { getDb, getSetting } from "@/lib/db";
import { runDedicatedCourseTutor, toGeminiErrorResponse } from "@/lib/gemini";
import type {
  Course,
  CourseTutorMessage,
  CourseTutorSession,
  Material,
  TermFinalQuestion,
  Topic,
  TopicFormula,
  TutorExpression,
  TutorMasteryStage,
  TutorTargetExamMode,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ sessionId: string }> }
) {
  try {
    const { sessionId } = await context.params;
    const sid = Number(sessionId);
    const db = getDb();
    const body = await req.json();

    const userText = String(body.message || "").trim();
    if (!userText) {
      return NextResponse.json({ error: "message is required" }, { status: 400 });
    }

    const sRow = db
      .prepare("SELECT * FROM course_tutor_sessions WHERE id = ?")
      .get(sid) as
      | {
          id: number;
          course_id: number;
          topic_id: number | null;
          title: string;
          mastery_stage: TutorMasteryStage;
          target_exam_mode: TutorTargetExamMode;
          selected_material_ids_json: string;
          last_interaction_id: string | null;
          created_at: string;
          updated_at: string;
        }
      | undefined;

    if (!sRow) {
      return NextResponse.json({ error: "Tutor session not found" }, { status: 404 });
    }

    // Allow overriding stage/topic/exam_mode/slides on the turn cleanly
    const effectiveTopicId =
      "topic_id" in body ? (body.topic_id ? Number(body.topic_id) : null) : sRow.topic_id;
    const effectiveStage: TutorMasteryStage = body.mastery_stage || sRow.mastery_stage;
    const effectiveExamMode: TutorTargetExamMode =
      body.target_exam_mode || sRow.target_exam_mode;
    const effectiveMatIds: number[] = Array.isArray(body.selected_material_ids)
      ? body.selected_material_ids.map(Number)
      : (JSON.parse(sRow.selected_material_ids_json || "[]") as number[]);

    const session: CourseTutorSession = {
      id: sRow.id,
      course_id: sRow.course_id,
      topic_id: effectiveTopicId,
      title: sRow.title,
      mastery_stage: effectiveStage,
      target_exam_mode: effectiveExamMode,
      selected_material_ids: effectiveMatIds,
      last_interaction_id: sRow.last_interaction_id,
      created_at: sRow.created_at,
      updated_at: sRow.updated_at,
    };

    const course = db
      .prepare("SELECT * FROM courses WHERE id = ?")
      .get(sRow.course_id) as unknown as Course;

    const allTopics = db
      .prepare("SELECT * FROM topics WHERE course_id = ? ORDER BY sort_order ASC")
      .all(sRow.course_id) as unknown as Topic[];

    const focusTopic = effectiveTopicId
      ? allTopics.find((t) => t.id === effectiveTopicId) || null
      : null;

    const includeFormulas = body.include_formulas !== false;
    const includeYoutubeSummary = body.include_youtube_summary !== false;

    const formulas = includeFormulas
      ? ((effectiveTopicId
          ? db
              .prepare("SELECT * FROM topic_formulas WHERE topic_id = ? ORDER BY id ASC")
              .all(effectiveTopicId)
          : db
              .prepare("SELECT * FROM topic_formulas WHERE course_id = ? ORDER BY topic_id ASC LIMIT 25")
              .all(sRow.course_id)) as unknown as TopicFormula[])
      : [];

    const effectiveFocusTopic =
      focusTopic && !includeYoutubeSummary
        ? { ...focusTopic, youtube_summary_notes: "" }
        : focusTopic;

    const allQuestions = db
      .prepare("SELECT * FROM questions WHERE course_id = ? ORDER BY year DESC")
      .all(sRow.course_id) as unknown as TermFinalQuestion[];

    const pastQuestions = allQuestions.filter((q) => {
      if (effectiveTopicId && q.topic_id && q.topic_id !== effectiveTopicId) return false;
      if (effectiveExamMode !== "all" && (q.eval_type || "term_final") !== effectiveExamMode) {
        return false;
      }
      return true;
    });

    const includeSenior =
      typeof body.include_senior_archive === "boolean"
        ? body.include_senior_archive
        : getSetting("include_senior_archive_in_ai") === "1";

    // Fetch selected slide PDFs/materials (or topic's slides if none manually pinned)
    let attachedMaterials: Material[] = [];
    if (effectiveMatIds.length > 0) {
      for (const mid of effectiveMatIds.slice(0, 3)) {
        const m = db
          .prepare("SELECT * FROM materials WHERE id = ? AND course_id = ?")
          .get(mid, sRow.course_id) as unknown as Material | undefined;
        if (m) attachedMaterials.push(m);
      }
    } else if (effectiveTopicId) {
      attachedMaterials = db
        .prepare(
          `SELECT * FROM materials
           WHERE topic_id = ?
             ${includeSenior ? "" : "AND COALESCE(source_scope, 'current_batch') = 'current_batch'"}
           ORDER BY created_at DESC LIMIT 2`
        )
        .all(effectiveTopicId) as unknown as Material[];
    }

    const historyRows = db
      .prepare("SELECT * FROM course_tutor_messages WHERE session_id = ? ORDER BY id ASC LIMIT 20")
      .all(sid) as Array<{
      id: number;
      session_id: number;
      role: "user" | "assistant";
      content: string;
      referenced_slides: string;
      tutor_expression: TutorExpression;
      tutor_gesture: string;
      created_at: string;
    }>;

    const history: CourseTutorMessage[] = historyRows.map((r) => ({
      ...r,
      referenced_slides: JSON.parse(r.referenced_slides || "[]"),
    }));

    const aiRes = await runDedicatedCourseTutor({
      course,
      session,
      focusTopic: effectiveFocusTopic,
      allTopics,
      formulas,
      pastQuestions,
      attachedMaterials,
      history,
      userMessage: userText,
      scratchpad: typeof body.scratchpad === "string" ? body.scratchpad : undefined,
    });

    // Save user message & assistant message
    const storedUserText =
      typeof body.scratchpad === "string" && body.scratchpad.trim()
        ? `${userText}\n\n[Scratchpad attached]\n\`\`\`\n${body.scratchpad.trim()}\n\`\`\``
        : userText;

    db.prepare(
      `INSERT INTO course_tutor_messages (session_id, role, content, referenced_slides, tutor_expression, tutor_gesture)
       VALUES (?, 'user', ?, '[]', 'idle', 'none')`
    ).run(sid, storedUserText);

    const aRes = db
      .prepare(
        `INSERT INTO course_tutor_messages (session_id, role, content, referenced_slides, tutor_expression, tutor_gesture)
         VALUES (?, 'assistant', ?, ?, ?, ?)`
      )
      .run(
        sid,
        aiRes.reply,
        JSON.stringify(aiRes.referenced_slides),
        aiRes.expression,
        aiRes.gesture
      );

    db.prepare(
      `UPDATE course_tutor_sessions
       SET topic_id = ?, mastery_stage = ?, target_exam_mode = ?, selected_material_ids_json = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      effectiveTopicId,
      effectiveStage,
      effectiveExamMode,
      JSON.stringify(effectiveMatIds),
      sid
    );

    return NextResponse.json({
      message: {
        id: Number(aRes.lastInsertRowid),
        session_id: sid,
        role: "assistant",
        content: aiRes.reply,
        referenced_slides: aiRes.referenced_slides,
        tutor_expression: aiRes.expression,
        tutor_gesture: aiRes.gesture,
        model_used: aiRes.model_used,
        fallback_used: aiRes.fallback_used,
        created_at: new Date().toISOString(),
      },
      model_used: aiRes.model_used,
      fallback_used: aiRes.fallback_used,
    });
  } catch (err) {
    console.error("POST /api/tutor/sessions/[sessionId]/message error:", err);
    return toGeminiErrorResponse(err, "Course Tutor request failed");
  }
}
