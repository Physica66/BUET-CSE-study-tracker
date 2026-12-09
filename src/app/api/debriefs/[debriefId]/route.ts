import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ debriefId: string }> }
) {
  try {
    const { debriefId } = await context.params;
    const db = getDb();
    db.prepare("DELETE FROM post_eval_debriefs WHERE id = ?").run(Number(debriefId));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/debriefs/[debriefId] error:", err);
    return NextResponse.json({ error: "Failed to delete debrief" }, { status: 500 });
  }
}
