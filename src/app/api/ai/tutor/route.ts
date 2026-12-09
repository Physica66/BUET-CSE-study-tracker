import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getLastGeminiRunMeta, runCourseTutor, toGeminiErrorResponse } from "@/lib/gemini";
import type { ChatMessage, Course, Material, TermFinalQuestion, Topic } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const { courseId, message, materialIds = [] } = await req.json();

    if (!courseId || !message || !String(message).trim()) {
      return NextResponse.json(
        { error: "courseId and message are required" },
        { status: 400 }
      );
    }

    const id = Number(courseId);
    const course = db
      .prepare("SELECT * FROM courses WHERE id = ?")
      .get(id) as unknown as Course | undefined;

    if (!course) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    const topics = db
      .prepare("SELECT * FROM topics WHERE course_id = ? ORDER BY sort_order ASC")
      .all(id) as unknown as Topic[];

    const questions = db
      .prepare("SELECT * FROM questions WHERE course_id = ? ORDER BY year DESC")
      .all(id) as unknown as TermFinalQuestion[];

    const history = db
      .prepare("SELECT * FROM chat_messages WHERE course_id = ? ORDER BY id ASC LIMIT 20")
      .all(id) as unknown as ChatMessage[];

    const attachedMaterials: Material[] = [];
    if (Array.isArray(materialIds) && materialIds.length > 0) {
      for (const mid of materialIds.slice(0, 3)) {
        const m = db
          .prepare("SELECT * FROM materials WHERE id = ? AND course_id = ?")
          .get(Number(mid), id) as unknown as Material | undefined;
        if (m) attachedMaterials.push(m);
      }
    }

    const userText = String(message).trim();
    const reply = await runCourseTutor(
      course,
      topics,
      questions,
      attachedMaterials,
      history.map((h) => ({ role: h.role, content: h.content })),
      userText
    );

    const meta = JSON.stringify({
      attachedMaterials: attachedMaterials.map((m) => ({ id: m.id, title: m.title })),
    });

    db.prepare(
      "INSERT INTO chat_messages (course_id, role, content, context_meta_json) VALUES (?, 'user', ?, ?)"
    ).run(id, userText, meta);

    const assistantRes = db
      .prepare(
        "INSERT INTO chat_messages (course_id, role, content, context_meta_json) VALUES (?, 'assistant', ?, ?)"
      )
      .run(id, reply, meta);

    const savedAssistant = db
      .prepare("SELECT * FROM chat_messages WHERE id = ?")
      .get(Number(assistantRes.lastInsertRowid));

    const metaRun = getLastGeminiRunMeta();

    return NextResponse.json({
      reply,
      message: savedAssistant,
      model_used: metaRun.model_used,
      fallback_used: metaRun.fallback_used,
    });
  } catch (err) {
    console.error("POST /api/ai/tutor error:", err);
    return toGeminiErrorResponse(err, "Tutor request failed");
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const courseId = Number(req.nextUrl.searchParams.get("courseId"));
    if (!courseId) {
      return NextResponse.json({ error: "courseId is required" }, { status: 400 });
    }
    const db = getDb();
    db.prepare("DELETE FROM chat_messages WHERE course_id = ?").run(courseId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/ai/tutor error:", err);
    return NextResponse.json({ error: "Failed to clear chat" }, { status: 500 });
  }
}
