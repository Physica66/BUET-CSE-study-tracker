import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ pinId: string }> }
) {
  try {
    const { pinId } = await context.params;
    const id = Number(pinId);
    const db = getDb();
    const body = await req.json();

    const updates: string[] = [];
    const vals: Array<string | number> = [];

    if ("completed" in body) {
      updates.push("completed = ?");
      vals.push(body.completed ? 1 : 0);
    }
    if ("title" in body) {
      updates.push("title = ?");
      vals.push(String(body.title).trim());
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: "No valid fields" }, { status: 400 });
    }

    vals.push(id);
    db.prepare(`UPDATE today_focus_pins SET ${updates.join(", ")} WHERE id = ?`).run(...vals);
    const pin = db.prepare("SELECT * FROM today_focus_pins WHERE id = ?").get(id);
    return NextResponse.json({ pin });
  } catch (err) {
    console.error("PATCH /api/focus-pins/[pinId] error:", err);
    return NextResponse.json({ error: "Failed to update focus pin" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ pinId: string }> }
) {
  try {
    const { pinId } = await context.params;
    const db = getDb();
    db.prepare("DELETE FROM today_focus_pins WHERE id = ?").run(Number(pinId));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/focus-pins/[pinId] error:", err);
    return NextResponse.json({ error: "Failed to delete focus pin" }, { status: 500 });
  }
}
