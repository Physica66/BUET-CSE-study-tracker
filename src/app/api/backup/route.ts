import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { NextResponse } from "next/server";
import { BACKUPS_DIR, getDb, UPLOADS_DIR } from "@/lib/db";
import type { LocalBackupInfo } from "@/lib/types";

export const dynamic = "force-dynamic";

const execFileAsync = promisify(execFile);

function ensureBackupsDir() {
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }
}

export async function GET() {
  try {
    ensureBackupsDir();
    const files = fs
      .readdirSync(BACKUPS_DIR)
      .filter((f) => f.endsWith(".zip"))
      .map((filename): LocalBackupInfo => {
        const stat = fs.statSync(path.join(BACKUPS_DIR, filename));
        return {
          filename,
          size_bytes: stat.size,
          created_at: stat.mtime.toISOString(),
          relative_path: `./backups/${filename}`,
        };
      })
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));

    return NextResponse.json({ backups: files });
  } catch (err) {
    console.error("GET /api/backup error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list backups" },
      { status: 500 }
    );
  }
}

export async function POST() {
  let stagingDir: string | null = null;
  try {
    ensureBackupsDir();
    const db = getDb();

    const now = new Date();
    const stamp = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, "0"),
      String(now.getDate()).padStart(2, "0"),
    ].join("-") +
      "_" +
      [
        String(now.getHours()).padStart(2, "0"),
        String(now.getMinutes()).padStart(2, "0"),
        String(now.getSeconds()).padStart(2, "0"),
      ].join("-");

    const zipName = `buet-cse-backup-${stamp}.zip`;
    const zipPath = path.join(BACKUPS_DIR, zipName);

    stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), "buet-cse-backup-"));
    const dbSnapshotPath = path.join(stagingDir, "study-tracker.db");

    // Atomic, WAL-safe SQLite snapshot
    const escapedPath = dbSnapshotPath.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escapedPath}'`);

    // Copy uploaded files into stagingDir/uploads if present
    const stagedUploads = path.join(stagingDir, "uploads");
    if (fs.existsSync(UPLOADS_DIR)) {
      fs.cpSync(UPLOADS_DIR, stagedUploads, { recursive: true });
    } else {
      fs.mkdirSync(stagedUploads, { recursive: true });
    }

    // Create timestamped zip inside ./backups/
    await execFileAsync("/usr/bin/zip", ["-rq", zipPath, "study-tracker.db", "uploads"], {
      cwd: stagingDir,
      timeout: 30000,
    });

    const stat = fs.statSync(zipPath);
    const backup: LocalBackupInfo = {
      filename: zipName,
      size_bytes: stat.size,
      created_at: stat.mtime.toISOString(),
      relative_path: `./backups/${zipName}`,
    };

    return NextResponse.json({ ok: true, backup }, { status: 201 });
  } catch (err) {
    console.error("POST /api/backup error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create local backup" },
      { status: 500 }
    );
  } finally {
    if (stagingDir && fs.existsSync(stagingDir)) {
      fs.rmSync(stagingDir, { recursive: true, force: true });
    }
  }
}
