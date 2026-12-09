import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ courseId: string; testId: string }> }
) {
  try {
    const { courseId, testId } = await context.params;
    const db = getDb();
    db.prepare("DELETE FROM model_tests WHERE id = ? AND course_id = ?").run(
      Number(testId),
      Number(courseId)
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/courses/[courseId]/model-tests/[testId] error:", err);
    return NextResponse.json({ error: "Failed to delete model test" }, { status: 500 });
  }
}
