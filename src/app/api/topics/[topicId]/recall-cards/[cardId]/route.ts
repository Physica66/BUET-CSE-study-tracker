import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

function computeNextSchedule(currentInterval: number, rating: string) {
  const now = new Date();
  let nextIntervalDays = 1;
  let addMs = 24 * 60 * 60 * 1000;

  if (rating === "again") {
    nextIntervalDays = 0;
    addMs = 10 * 60 * 1000; // 10 minutes
  } else if (rating === "hard") {
    nextIntervalDays = Math.max(0.5, currentInterval ? currentInterval * 1.2 : 0.5);
    addMs = nextIntervalDays * 24 * 60 * 60 * 1000;
  } else if (rating === "good") {
    nextIntervalDays = currentInterval >= 1 ? Math.round(currentInterval * 2.2) : 2;
    addMs = nextIntervalDays * 24 * 60 * 60 * 1000;
  } else if (rating === "easy") {
    nextIntervalDays = currentInterval >= 1 ? Math.round(currentInterval * 3.0) : 5;
    addMs = nextIntervalDays * 24 * 60 * 60 * 1000;
  }

  const nextDate = new Date(now.getTime() + addMs);
  // Store in SQLite-compatible UTC datetime string "YYYY-MM-DD HH:MM:SS"
  const sqliteUtc = nextDate.toISOString().replace("T", " ").slice(0, 19);
  return { nextIntervalDays, nextReviewAt: sqliteUtc };
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ topicId: string; cardId: string }> }
) {
  try {
    const { topicId, cardId } = await context.params;
    const tid = Number(topicId);
    const cid = Number(cardId);
    const db = getDb();
    const body = await req.json();

    const existing = db
      .prepare("SELECT * FROM recall_cards WHERE id = ? AND topic_id = ?")
      .get(cid, tid) as { id: number; interval_days: number } | undefined;

    if (!existing) {
      return NextResponse.json({ error: "Recall card not found" }, { status: 404 });
    }

    if (body.rating && ["again", "hard", "good", "easy"].includes(body.rating)) {
      const { nextIntervalDays, nextReviewAt } = computeNextSchedule(
        Number(existing.interval_days) || 0,
        body.rating
      );
      db.prepare(
        `UPDATE recall_cards
         SET last_rating = ?, interval_days = ?, review_count = review_count + 1, next_review_at = ?
         WHERE id = ? AND topic_id = ?`
      ).run(body.rating, nextIntervalDays, nextReviewAt, cid, tid);
    } else {
      const updates: string[] = [];
      const vals: Array<string | number> = [];
      if ("front" in body) {
        updates.push("front = ?");
        vals.push(String(body.front).trim());
      }
      if ("back" in body) {
        updates.push("back = ?");
        vals.push(String(body.back).trim());
      }
      if (updates.length > 0) {
        vals.push(cid, tid);
        db.prepare(`UPDATE recall_cards SET ${updates.join(", ")} WHERE id = ? AND topic_id = ?`).run(
          ...vals
        );
      }
    }

    const updated = db.prepare("SELECT * FROM recall_cards WHERE id = ?").get(cid);
    return NextResponse.json({ card: updated });
  } catch (err) {
    console.error("PATCH /api/topics/[topicId]/recall-cards/[cardId] error:", err);
    return NextResponse.json({ error: "Failed to update recall card" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ topicId: string; cardId: string }> }
) {
  try {
    const { topicId, cardId } = await context.params;
    const db = getDb();
    db.prepare("DELETE FROM recall_cards WHERE id = ? AND topic_id = ?").run(
      Number(cardId),
      Number(topicId)
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/topics/[topicId]/recall-cards/[cardId] error:", err);
    return NextResponse.json({ error: "Failed to delete recall card" }, { status: 500 });
  }
}
