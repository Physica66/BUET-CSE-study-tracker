import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ topicId: string; formulaId: string }> }
) {
  try {
    const { topicId, formulaId } = await context.params;
    const tid = Number(topicId);
    const fid = Number(formulaId);
    const db = getDb();
    const body = await req.json();

    const updates: string[] = [];
    const vals: Array<string | number | null> = [];

    if ("title" in body) {
      updates.push("title = ?");
      vals.push(String(body.title).trim());
    }
    if ("formula_latex" in body) {
      updates.push("formula_latex = ?");
      vals.push(String(body.formula_latex).trim());
    }
    if ("conditions_or_notes" in body) {
      updates.push("conditions_or_notes = ?");
      vals.push(String(body.conditions_or_notes ?? "").trim());
    }
    if ("source_material_id" in body) {
      updates.push("source_material_id = ?");
      vals.push(body.source_material_id ? Number(body.source_material_id) : null);
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: "No valid fields to update" }, { status: 400 });
    }

    vals.push(fid, tid);
    db.prepare(
      `UPDATE topic_formulas SET ${updates.join(", ")} WHERE id = ? AND topic_id = ?`
    ).run(...vals);

    const formula = db
      .prepare(
        `SELECT f.*, m.title AS source_material_title
         FROM topic_formulas f
         LEFT JOIN materials m ON m.id = f.source_material_id
         WHERE f.id = ?`
      )
      .get(fid);

    return NextResponse.json({ formula });
  } catch (err) {
    console.error("PATCH /api/topics/[topicId]/formulas/[formulaId] error:", err);
    return NextResponse.json({ error: "Failed to update formula" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ topicId: string; formulaId: string }> }
) {
  try {
    const { topicId, formulaId } = await context.params;
    const db = getDb();
    db.prepare("DELETE FROM topic_formulas WHERE id = ? AND topic_id = ?").run(
      Number(formulaId),
      Number(topicId)
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/topics/[topicId]/formulas/[formulaId] error:", err);
    return NextResponse.json({ error: "Failed to delete formula" }, { status: 500 });
  }
}
