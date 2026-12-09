import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getDb, UPLOADS_DIR } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ materialId: string }> }
) {
  try {
    const { materialId } = await context.params;
    const id = Number(materialId);
    const db = getDb();
    const body = await req.json();

    const updates: string[] = [];
    const values: Array<string | number | null> = [];

    if ("title" in body) {
      updates.push("title = ?");
      values.push(String(body.title).trim());
    }
    if ("topic_id" in body) {
      updates.push("topic_id = ?");
      values.push(body.topic_id ? Number(body.topic_id) : null);
    }
    if ("kind" in body) {
      updates.push("kind = ?");
      values.push(String(body.kind));
    }
    if ("lecture_number" in body) {
      updates.push("lecture_number = ?");
      values.push(body.lecture_number ? String(body.lecture_number).trim() : null);
    }
    if ("version_tag" in body) {
      updates.push("version_tag = ?");
      values.push(body.version_tag ? String(body.version_tag).trim() : null);
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }

    values.push(id);
    db.prepare(`UPDATE materials SET ${updates.join(", ")} WHERE id = ?`).run(...values);

    const updated = db
      .prepare(
        `SELECT m.*, t.title AS topic_title
         FROM materials m
         LEFT JOIN topics t ON t.id = m.topic_id
         WHERE m.id = ?`
      )
      .get(id);

    return NextResponse.json({ material: updated });
  } catch (err) {
    console.error("PATCH /api/materials/[materialId] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update material" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ materialId: string }> }
) {
  try {
    const { materialId } = await context.params;
    const id = Number(materialId);
    const db = getDb();

    const mat = db
      .prepare("SELECT file_path, is_workspace_link FROM materials WHERE id = ?")
      .get(id) as { file_path: string; is_workspace_link?: number } | undefined;

    // Never unlink workspace-linked Senior Archive files on disk!
    if (mat && !mat.is_workspace_link) {
      const fullPath = path.join(UPLOADS_DIR, mat.file_path);
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
    }

    db.prepare("DELETE FROM materials WHERE id = ?").run(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/materials/[materialId] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete material" },
      { status: 500 }
    );
  }
}
