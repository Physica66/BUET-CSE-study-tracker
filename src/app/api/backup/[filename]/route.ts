import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { BACKUPS_DIR } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  try {
    const { filename } = await context.params;
    const safeName = path.basename(filename);
    if (!safeName.endsWith(".zip")) {
      return NextResponse.json({ error: "Invalid backup filename" }, { status: 400 });
    }

    const fullPath = path.resolve(BACKUPS_DIR, safeName);
    const rootPath = path.resolve(BACKUPS_DIR);
    if (!fullPath.startsWith(rootPath) || !fs.existsSync(fullPath)) {
      return NextResponse.json({ error: "Backup file not found" }, { status: 404 });
    }

    const buffer = fs.readFileSync(fullPath);
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${safeName}"`,
      },
    });
  } catch (err) {
    console.error("GET /api/backup/[filename] error:", err);
    return NextResponse.json({ error: "Failed to download backup" }, { status: 500 });
  }
}
