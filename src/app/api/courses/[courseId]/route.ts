import { NextRequest, NextResponse } from "next/server";
import { getDb, getSetting } from "@/lib/db";
import type {
  ChatMessage,
  Course,
  FeynmanCheckRecord,
  FeynmanFeedback,
  Material,
  MistakeEntry,
  PostEvalDebrief,
  QuestionSolveLog,
  RecallCard,
  SessionalItem,
  TermFinalQuestion,
  Topic,
  TopicAnalytics,
  TopicFormula,
  TopicYoutubeClass,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ courseId: string }> }
) {
  try {
    const { courseId } = await context.params;
    const id = Number(courseId);
    const db = getDb();

    const course = db
      .prepare("SELECT * FROM courses WHERE id = ?")
      .get(id) as unknown as Course | undefined;

    if (!course) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    const topics = db
      .prepare("SELECT * FROM topics WHERE course_id = ? ORDER BY sort_order ASC, id ASC")
      .all(id) as unknown as Topic[];

    const materials = db
      .prepare(
        `SELECT m.*, t.title AS topic_title
         FROM materials m
         LEFT JOIN topics t ON t.id = m.topic_id
         WHERE m.course_id = ?
         ORDER BY m.created_at DESC, m.id DESC`
      )
      .all(id) as unknown as Material[];

    const rawQuestions = db
      .prepare(
        `SELECT q.*, t.title AS topic_title
         FROM questions q
         LEFT JOIN topics t ON t.id = q.topic_id
         WHERE q.course_id = ?
         ORDER BY q.year ASC, q.section_set ASC, q.question_part ASC, q.id ASC`
      )
      .all(id) as unknown as Array<TermFinalQuestion & { figure_images_json?: string }>;

    const questions: TermFinalQuestion[] = rawQuestions.map((q) => {
      let figure_images: string[] = [];
      try {
        const parsed = JSON.parse(q.figure_images_json || "[]");
        if (Array.isArray(parsed)) {
          figure_images = parsed.filter((x): x is string => typeof x === "string" && x.length > 0);
        }
      } catch {
        figure_images = [];
      }
      return {
        ...q,
        tables_md: q.tables_md || "",
        figure_description: q.figure_description || "",
        figure_diagram: q.figure_diagram || "",
        figure_images,
      };
    });

    const sessionals = db
      .prepare(
        `SELECT s.*, c.code AS course_code, c.title AS course_title, c.color AS course_color
         FROM sessional_items s
         JOIN courses c ON c.id = s.course_id
         WHERE s.course_id = ?
         ORDER BY
           CASE WHEN s.status IN ('todo', 'in_progress') THEN 0 ELSE 1 END,
           CASE WHEN s.due_date IS NULL THEN 1 ELSE 0 END,
           s.due_date ASC`
      )
      .all(id) as unknown as SessionalItem[];

    const chatHistory = db
      .prepare("SELECT * FROM chat_messages WHERE course_id = ? ORDER BY id ASC LIMIT 60")
      .all(id) as unknown as ChatMessage[];

    const youtubeClasses = db
      .prepare(
        `SELECT * FROM topic_youtube_classes
         WHERE course_id = ?
         ORDER BY
           topic_id ASC,
           CASE WHEN playlist_id IS NULL THEN 1 ELSE 0 END,
           playlist_id ASC,
           COALESCE(position_index, 999999) ASC,
           id ASC`
      )
      .all(id) as unknown as TopicYoutubeClass[];

    const rawFeynman = db
      .prepare("SELECT * FROM feynman_checks WHERE course_id = ? ORDER BY id DESC LIMIT 100")
      .all(id) as Array<{
      id: number;
      course_id: number;
      topic_id: number;
      student_explanation: string;
      score: number;
      feedback_json: string;
      created_at: string;
    }>;

    const feynmanChecks: FeynmanCheckRecord[] = rawFeynman.map((r) => ({
      id: r.id,
      course_id: r.course_id,
      topic_id: r.topic_id,
      student_explanation: r.student_explanation,
      score: r.score,
      feedback: JSON.parse(r.feedback_json) as FeynmanFeedback,
      created_at: r.created_at,
    }));

    const recallCards = db
      .prepare(
        `SELECT rc.*, t.title AS topic_title
         FROM recall_cards rc
         LEFT JOIN topics t ON t.id = rc.topic_id
         WHERE rc.course_id = ?
         ORDER BY rc.next_review_at ASC, rc.id ASC`
      )
      .all(id) as unknown as RecallCard[];

    const mistakes = db
      .prepare(
        `SELECT m.*, t.title AS topic_title
         FROM mistake_graveyard m
         LEFT JOIN topics t ON t.id = m.topic_id
         WHERE m.course_id = ?
         ORDER BY CASE WHEN m.status = 'active' THEN 0 ELSE 1 END, COALESCE(m.next_review_at, m.created_at) ASC, m.id DESC`
      )
      .all(id) as unknown as MistakeEntry[];

    const debriefs = db
      .prepare("SELECT * FROM post_eval_debriefs WHERE course_id = ? ORDER BY eval_date DESC, id DESC")
      .all(id) as unknown as PostEvalDebrief[];

    const formulas = db
      .prepare(
        `SELECT f.*, t.title AS topic_title, m.title AS source_material_title
         FROM topic_formulas f
         LEFT JOIN topics t ON t.id = f.topic_id
         LEFT JOIN materials m ON m.id = f.source_material_id
         WHERE f.course_id = ?
         ORDER BY f.topic_id ASC, f.id ASC`
      )
      .all(id) as unknown as TopicFormula[];

    const rawSolveLogs = db
      .prepare(
        `SELECT l.*, q.question_part, q.statement AS question_statement, t.title AS topic_title
         FROM question_solve_logs l
         JOIN questions q ON q.id = l.question_id
         LEFT JOIN topics t ON t.id = q.topic_id
         WHERE l.course_id = ?
         ORDER BY l.id DESC
         LIMIT 60`
      )
      .all(id) as Array<{
      id: number;
      question_id: number;
      course_id: number;
      question_part: string;
      question_statement: string;
      topic_title: string | null;
      confidence: QuestionSolveLog["confidence"];
      outcome: QuestionSolveLog["outcome"];
      awarded_marks: number | null;
      max_marks: number | null;
      image_paths_json: string;
      ai_feedback_json: string | null;
      notes: string;
      created_at: string;
    }>;

    const solveLogs: QuestionSolveLog[] = rawSolveLogs.map((l) => ({
      id: l.id,
      question_id: l.question_id,
      course_id: l.course_id,
      question_part: l.question_part,
      question_statement: l.question_statement,
      topic_title: l.topic_title,
      confidence: l.confidence,
      outcome: l.outcome,
      awarded_marks: l.awarded_marks,
      max_marks: l.max_marks,
      image_paths: JSON.parse(l.image_paths_json || "[]"),
      ai_feedback: l.ai_feedback_json ? JSON.parse(l.ai_feedback_json) : null,
      notes: l.notes,
      created_at: l.created_at,
    }));

    const nowSqliteUtc = new Date().toISOString().replace("T", " ").slice(0, 19);

    // Compute per-topic analytics & exam priority score
    const topicAnalytics: TopicAnalytics[] = topics.map((topic) => {
      const tMaterials = materials.filter((m) => m.topic_id === topic.id);
      const tQuestions = questions.filter((q) => q.topic_id === topic.id);
      const tYoutube = youtubeClasses.filter((y) => y.topic_id === topic.id);
      const tRecall = recallCards.filter((rc) => rc.topic_id === topic.id);
      const tFormulas = formulas.filter((f) => f.topic_id === topic.id);
      const tDueRecall = tRecall.filter((rc) => rc.next_review_at <= nowSqliteUtc);
      const tLatestFeynman = feynmanChecks.find((fc) => fc.topic_id === topic.id);
      const solvedCount = tQuestions.filter((q) => q.status === "solved").length;
      const resolveCount = tQuestions.filter((q) => q.status === "resolve_before_exam").length;
      const totalMarks = tQuestions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0);
      const yearsAppeared = Array.from(new Set(tQuestions.map((q) => q.year))).sort((a, b) => b - a);
      const solveRate = tQuestions.length > 0 ? Math.round((solvedCount / tQuestions.length) * 100) : 0;

      // Priority score: high historical marks + low solve rate + incomplete mastery stages
      const stagesDone =
        topic.stage_slide_reviewed +
        topic.stage_note_added +
        topic.stage_qbank_solved +
        topic.stage_revision_ready;
      const unsolvedMarks = tQuestions
        .filter((q) => q.status !== "solved")
        .reduce((sum, q) => sum + (Number(q.marks) || 0), 0);
      const priorityScore = Math.round(
        unsolvedMarks * 2 +
          totalMarks * (1 - solveRate / 100) +
          (4 - stagesDone) * 3 +
          resolveCount * 4
      );

      return {
        ...topic,
        material_count: tMaterials.length,
        question_count: tQuestions.length,
        solved_count: solvedCount,
        resolve_count: resolveCount,
        total_marks: totalMarks,
        years_appeared: yearsAppeared,
        solve_rate: solveRate,
        priority_score: priorityScore,
        youtube_count: tYoutube.length,
        youtube_completed_count: tYoutube.filter((y) => y.completed === 1).length,
        due_recall_count: tDueRecall.length,
        total_recall_count: tRecall.length,
        latest_feynman_score: tLatestFeynman ? tLatestFeynman.score : null,
        formula_count: tFormulas.length,
      };
    });

    // Build year-over-year trend table (for charts)
    const yearsSet = Array.from(new Set(questions.map((q) => q.year))).sort((a, b) => a - b);
    const yearTrends = yearsSet.map((year) => {
      const yQs = questions.filter((q) => q.year === year);
      const solvedMarks = yQs
        .filter((q) => q.status === "solved")
        .reduce((s, q) => s + Number(q.marks || 0), 0);
      const totalMarks = yQs.reduce((s, q) => s + Number(q.marks || 0), 0);
      const topTopicsMap = new Map<string, number>();
      for (const q of yQs) {
        const key = q.topic_title || "Unmapped";
        topTopicsMap.set(key, (topTopicsMap.get(key) || 0) + Number(q.marks || 0));
      }
      const topTopic = Array.from(topTopicsMap.entries()).sort((a, b) => b[1] - a[1])[0];
      return {
        year,
        question_count: yQs.length,
        solved_count: yQs.filter((q) => q.status === "solved").length,
        total_marks: totalMarks,
        solved_marks: solvedMarks,
        top_topic: topTopic ? `${topTopic[0]} (${topTopic[1]}m)` : "—",
      };
    });

    const stratRow = db
      .prepare("SELECT * FROM course_archive_strategies WHERE course_id = ?")
      .get(id) as
      | {
          id: number;
          course_id: number;
          strategy_md: string;
          instructor_notes_json: string;
          links_json: string;
          scanned_file_count: number;
          updated_at: string;
        }
      | undefined;

    const archiveStrategy = stratRow
      ? {
          id: stratRow.id,
          course_id: stratRow.course_id,
          strategy_md: stratRow.strategy_md,
          instructor_notes: JSON.parse(stratRow.instructor_notes_json || "[]"),
          links: JSON.parse(stratRow.links_json || "[]"),
          scanned_file_count: stratRow.scanned_file_count,
          updated_at: stratRow.updated_at,
        }
      : null;

    return NextResponse.json({
      course,
      topics: topicAnalytics,
      materials,
      questions,
      sessionals,
      youtubeClasses,
      feynmanChecks,
      recallCards,
      mistakes,
      debriefs,
      formulas,
      solveLogs,
      yearTrends,
      chatHistory,
      archiveStrategy,
      includeSeniorArchiveInAi: getSetting("include_senior_archive_in_ai") === "1",
    });
  } catch (err) {
    console.error("GET /api/courses/[courseId] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load course" },
      { status: 500 }
    );
  }
}
