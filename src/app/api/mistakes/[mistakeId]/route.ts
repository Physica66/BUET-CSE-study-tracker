import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ mistakeId: string }> }
) {
  try {
    const { mistakeId } = await context.params;
    const id = Number(mistakeId);
    const db = getDb();
    const body = await req.json();

    const updates: string[] = [];
    const vals: Array<string | number | null> = [];

    if ("status" in body) {
      updates.push("status = ?");
      vals.push(body.status === "mastered" ? "mastered" : "active");
    }
    if (body.reviewed === true) {
      const next = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)
        .toISOString()
        .replace("T", " ")
        .slice(0, 19);
      updates.push("review_count = review_count + 1");
      updates.push("next_review_at = ?");
      vals.push(next);
    }
    if ("correct_fix" in body) {
      updates.push("correct_fix = ?");
      vals.push(String(body.correct_fix ?? ""));
    }
    if ("prevention_rule" in body) {
      updates.push("prevention_rule = ?");
      vals.push(String(body.prevention_rule ?? ""));
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: "No valid fields" }, { status: 400 });
    }

    vals.push(id);
    db.prepare(`UPDATE mistake_graveyard SET ${updates.join(", ")} WHERE id = ?`).run(...vals);

    const updated = db
      .prepare(
        `SELECT m.*, t.title AS topic_title
         FROM mistake_graveyard m
         LEFT JOIN topics t ON t.id = m.topic_id
         WHERE m.id = ?`
      )
      .get(id);

    return NextResponse.json({ mistake: updated });
  } catch (err) {
    console.error("PATCH /api/mistakes/[mistakeId] error:", err);
    return NextResponse.json({ error: "Failed to update mistake" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ mistakeId: string }> }
) {
  try {
    const { mistakeId } = await context.params;
    const db = getDb();
    db.prepare("DELETE FROM mistake_graveyard WHERE id = ?").run(Number(mistakeId));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/mistakes/[mistakeId] error:", err);
    return NextResponse.json({ error: "Failed to delete mistake" }, { status: 500 });
  }
}
