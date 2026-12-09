import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ itemId: string }> }
) {
  try {
    const { itemId } = await context.params;
    const id = Number(itemId);
    const db = getDb();
    const body = await req.json();

    const allowed = [
      "kind",
      "title",
      "description",
      "due_date",
      "status",
      "weight_marks",
      "obtained_marks",
      "linked_topic_id",
      "edge_cases_tested",
      "complexity_analyzed",
      "output_verified",
      "viva_walkthrough_done",
    ] as const;

    const updates: string[] = [];
    const values: Array<string | number | null> = [];

    for (const key of allowed) {
      if (key in body) {
        updates.push(`${key} = ?`);
        if (
          key === "edge_cases_tested" ||
          key === "complexity_analyzed" ||
          key === "output_verified" ||
          key === "viva_walkthrough_done"
        ) {
          values.push(body[key] ? 1 : 0);
        } else if (key === "weight_marks" || key === "obtained_marks" || key === "linked_topic_id") {
          values.push(body[key] !== null && body[key] !== "" ? Number(body[key]) : null);
        } else if (key === "due_date") {
          values.push(body[key] ? String(body[key]) : null);
        } else {
          values.push(String(body[key] ?? ""));
        }
      }
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: "No valid fields to update" }, { status: 400 });
    }

    values.push(id);
    db.prepare(`UPDATE sessional_items SET ${updates.join(", ")} WHERE id = ?`).run(...values);

    const updated = db
      .prepare(
        `SELECT s.*, c.code AS course_code, c.title AS course_title, c.color AS course_color
         FROM sessional_items s
         JOIN courses c ON c.id = s.course_id
         WHERE s.id = ?`
      )
      .get(id);

    return NextResponse.json({ item: updated });
  } catch (err) {
    console.error("PATCH /api/sessionals/[itemId] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update sessional item" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ itemId: string }> }
) {
  try {
    const { itemId } = await context.params;
    const db = getDb();
    db.prepare("DELETE FROM sessional_items WHERE id = ?").run(Number(itemId));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/sessionals/[itemId] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete sessional item" },
      { status: 500 }
    );
  }
}
