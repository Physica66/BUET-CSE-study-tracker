import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ slotId: string }> }
) {
  try {
    const { slotId } = await context.params;
    const id = Number(slotId);
    const db = getDb();
    const body = await req.json();

    const allowed = [
      "day_of_week",
      "start_time",
      "end_time",
      "course_id",
      "course_code_raw",
      "slot_type",
      "room",
      "notes",
    ] as const;

    const updates: string[] = [];
    const values: Array<string | number | null> = [];

    for (const key of allowed) {
      if (key in body) {
        updates.push(`${key} = ?`);
        if (key === "course_id") {
          values.push(body[key] ? Number(body[key]) : null);
        } else {
          values.push(String(body[key] ?? "").trim());
        }
      }
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: "No valid fields to update" }, { status: 400 });
    }

    values.push(id);
    db.prepare(`UPDATE routine_slots SET ${updates.join(", ")} WHERE id = ?`).run(...values);

    const updated = db
      .prepare(
        `SELECT r.*, c.title AS course_title, c.color AS course_color
         FROM routine_slots r
         LEFT JOIN courses c ON c.id = r.course_id
         WHERE r.id = ?`
      )
      .get(id);

    return NextResponse.json({ slot: updated });
  } catch (err) {
    console.error("PATCH /api/routine/slots/[slotId] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update slot" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ slotId: string }> }
) {
  try {
    const { slotId } = await context.params;
    const db = getDb();
    db.prepare("DELETE FROM routine_slots WHERE id = ?").run(Number(slotId));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/routine/slots/[slotId] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete slot" },
      { status: 500 }
    );
  }
}
