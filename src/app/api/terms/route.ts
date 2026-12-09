import { NextRequest, NextResponse } from "next/server";
import { BUET_CSE_CURRICULUM } from "@/lib/curriculum";
import { getDb, seedTermIntoDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const body = await req.json();

    if (body.action === "activate" && body.termId) {
      db.prepare("UPDATE terms SET is_active = 0").run();
      db.prepare("UPDATE terms SET is_active = 1 WHERE id = ?").run(Number(body.termId));
      return NextResponse.json({ ok: true });
    }

    if (body.action === "add_catalog" && body.code) {
      const def = BUET_CSE_CURRICULUM.find((t) => t.code === body.code);
      if (!def) {
        return NextResponse.json({ error: "Catalog term not found" }, { status: 404 });
      }
      const termId = seedTermIntoDb(db, def, true);
      return NextResponse.json({ ok: true, termId });
    }

    if (body.action === "create_custom" && body.code && body.name) {
      db.prepare("UPDATE terms SET is_active = 0").run();
      const res = db
        .prepare("INSERT INTO terms (code, name, is_active) VALUES (?, ?, 1)")
        .run(String(body.code).trim(), String(body.name).trim());
      return NextResponse.json({ ok: true, termId: Number(res.lastInsertRowid) });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    console.error("POST /api/terms error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Term operation failed" },
      { status: 500 }
    );
  }
}
