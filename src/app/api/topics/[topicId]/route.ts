import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ topicId: string }> }
) {
  try {
    const { topicId } = await context.params;
    const id = Number(topicId);
    const db = getDb();
    const body = await req.json();

    const allowed = [
      "module_group",
      "title",
      "description",
      "stage_slide_reviewed",
      "stage_note_added",
      "stage_qbank_solved",
      "stage_revision_ready",
      "confidence",
      "notes_md",
    ] as const;

    const updates: string[] = [];
    const values: Array<string | number> = [];

    for (const key of allowed) {
      if (key in body) {
        updates.push(`${key} = ?`);
        if (key.startsWith("stage_")) {
          values.push(body[key] ? 1 : 0);
        } else if (key === "confidence") {
          values.push(Math.max(1, Math.min(5, Number(body[key]) || 1)));
        } else {
          values.push(String(body[key] ?? ""));
        }
      }
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: "No valid fields to update" }, { status: 400 });
    }

    updates.push("updated_at = datetime('now')");
    values.push(id);

    db.prepare(`UPDATE topics SET ${updates.join(", ")} WHERE id = ?`).run(...values);
    const updated = db.prepare("SELECT * FROM topics WHERE id = ?").get(id);

    return NextResponse.json({ topic: updated });
  } catch (err) {
    console.error("PATCH /api/topics/[topicId] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update topic" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ topicId: string }> }
) {
  try {
    const { topicId } = await context.params;
    const db = getDb();
    db.prepare("DELETE FROM topics WHERE id = ?").run(Number(topicId));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/topics/[topicId] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete topic" },
      { status: 500 }
    );
  }
}
