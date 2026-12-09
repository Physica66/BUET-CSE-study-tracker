import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const body = await req.json();

    if (body.action === "clear_all") {
      db.prepare("DELETE FROM notification_snoozes").run();
      return NextResponse.json({ ok: true });
    }

    const alertKey = String(body.alert_key || "").trim();
    const hours = Math.max(0.5, Math.min(24, Number(body.hours) || 2));
    if (!alertKey) {
      return NextResponse.json({ error: "alert_key is required" }, { status: 400 });
    }

    const until = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
    db.prepare(
      `INSERT INTO notification_snoozes (alert_key, snoozed_until)
       VALUES (?, ?)
       ON CONFLICT(alert_key) DO UPDATE SET snoozed_until = excluded.snoozed_until`
    ).run(alertKey, until);

    return NextResponse.json({ ok: true, snoozed_until: until });
  } catch (err) {
    console.error("POST /api/notifications/snooze error:", err);
    return NextResponse.json({ error: "Failed to snooze alert" }, { status: 500 });
  }
}
