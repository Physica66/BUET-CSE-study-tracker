import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { parseYouTubeUrl } from "@/lib/youtube";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ topicId: string; classId: string }> }
) {
  try {
    const { topicId, classId } = await context.params;
    const tid = Number(topicId);
    const cid = Number(classId);
    const db = getDb();
    const body = await req.json();

    const existing = db
      .prepare("SELECT * FROM topic_youtube_classes WHERE id = ? AND topic_id = ?")
      .get(cid, tid);

    if (!existing) {
      return NextResponse.json({ error: "YouTube class not found" }, { status: 404 });
    }

    const updates: string[] = [];
    const values: Array<string | number | null> = [];

    if ("title" in body) {
      updates.push("title = ?");
      values.push(String(body.title).trim());
    }
    if ("youtube_url" in body) {
      const parsed = parseYouTubeUrl(String(body.youtube_url));
      updates.push("youtube_url = ?");
      values.push(parsed.canonicalUrl);
      updates.push("video_id = ?");
      values.push(parsed.videoId);
    }
    if ("channel_name" in body) {
      updates.push("channel_name = ?");
      values.push(body.channel_name ? String(body.channel_name).trim() : null);
    }
    if ("student_notes" in body) {
      updates.push("student_notes = ?");
      values.push(String(body.student_notes ?? ""));
    }
    if ("completed" in body) {
      const isDone = body.completed ? 1 : 0;
      updates.push("completed = ?");
      values.push(isDone);
      updates.push("completed_at = ?");
      values.push(isDone ? new Date().toISOString() : null);
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: "No valid fields to update" }, { status: 400 });
    }

    values.push(cid, tid);
    db.prepare(
      `UPDATE topic_youtube_classes SET ${updates.join(", ")} WHERE id = ? AND topic_id = ?`
    ).run(...values);

    const updated = db
      .prepare("SELECT * FROM topic_youtube_classes WHERE id = ?")
      .get(cid);

    return NextResponse.json({ item: updated });
  } catch (err) {
    console.error("PATCH /api/topics/[topicId]/youtube-classes/[classId] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update YouTube class" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ topicId: string; classId: string }> }
) {
  try {
    const { topicId, classId } = await context.params;
    const db = getDb();
    db.prepare("DELETE FROM topic_youtube_classes WHERE id = ? AND topic_id = ?").run(
      Number(classId),
      Number(topicId)
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/topics/[topicId]/youtube-classes/[classId] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete YouTube class" },
      { status: 500 }
    );
  }
}
