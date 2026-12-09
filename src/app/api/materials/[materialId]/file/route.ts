import fs from "node:fs";
import { NextRequest, NextResponse } from "next/server";
import { getDb, resolveMaterialDiskPath } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ materialId: string }> }
) {
  try {
    const { materialId } = await context.params;
    const db = getDb();
    const mat = db
      .prepare("SELECT title, file_path, mime_type, is_workspace_link FROM materials WHERE id = ?")
      .get(Number(materialId)) as
      | { title: string; file_path: string; mime_type: string; is_workspace_link?: number }
      | undefined;

    if (!mat) {
      return NextResponse.json({ error: "Material not found" }, { status: 404 });
    }

    const fullPath = resolveMaterialDiskPath(mat.file_path, mat.is_workspace_link);
    if (!fullPath || !fs.existsSync(fullPath)) {
      return NextResponse.json({ error: "File not found on disk" }, { status: 404 });
    }

    const buffer = fs.readFileSync(fullPath);
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": mat.mime_type || "application/octet-stream",
        "Content-Disposition": `inline; filename="${encodeURIComponent(mat.title)}"`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err) {
    console.error("GET /api/materials/[materialId]/file error:", err);
    return NextResponse.json({ error: "Failed to stream file" }, { status: 500 });
  }
}
