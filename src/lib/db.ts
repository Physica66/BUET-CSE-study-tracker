import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { BUET_CSE_CURRICULUM, SeedTerm } from "./curriculum";

export const WORKSPACE_ROOT = path.resolve(process.cwd());
const DATA_DIR = path.join(WORKSPACE_ROOT, "data");
export const DB_PATH = path.join(DATA_DIR, "study-tracker.db");
export const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
export const BACKUPS_DIR = path.join(WORKSPACE_ROOT, "backups");

export function resolveMaterialDiskPath(
  filePath: string,
  isWorkspaceLink?: number | boolean | null
): string | null {
  const baseRoot = isWorkspaceLink ? WORKSPACE_ROOT : path.resolve(UPLOADS_DIR);
  const resolved = path.resolve(baseRoot, filePath);
  if (!resolved.startsWith(baseRoot + path.sep) && resolved !== baseRoot) {
    return null;
  }
  return resolved;
}

declare global {
  // eslint-disable-next-line no-var
  var __studyTrackerDb: DatabaseSync | undefined;
}

function ensureDirectories() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function initSchema(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS terms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      term_id INTEGER NOT NULL REFERENCES terms(id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      title TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('theory', 'sessional')),
      credits REAL NOT NULL DEFAULT 3.0,
      hours_per_week REAL NOT NULL DEFAULT 3.0,
      old_equivalent TEXT,
      prerequisite TEXT,
      color TEXT NOT NULL DEFAULT '#9B1C24',
      syllabus_raw TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(term_id, code)
    );

    CREATE TABLE IF NOT EXISTS topics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      module_group TEXT NOT NULL DEFAULT 'General',
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      stage_slide_reviewed INTEGER NOT NULL DEFAULT 0,
      stage_note_added INTEGER NOT NULL DEFAULT 0,
      stage_qbank_solved INTEGER NOT NULL DEFAULT 0,
      stage_revision_ready INTEGER NOT NULL DEFAULT 0,
      confidence INTEGER NOT NULL DEFAULT 1,
      notes_md TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS materials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      topic_id INTEGER REFERENCES topics(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('slide', 'handwritten_note', 'question_paper', 'book_ref', 'solution')),
      lecture_number TEXT,
      version_tag TEXT,
      file_path TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL DEFAULT 0,
      ai_summary TEXT,
      ai_tags_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      topic_id INTEGER REFERENCES topics(id) ON DELETE SET NULL,
      year INTEGER NOT NULL,
      term_label TEXT NOT NULL DEFAULT '',
      source_course_code TEXT NOT NULL DEFAULT '',
      section_set TEXT NOT NULL DEFAULT 'Section A',
      question_part TEXT NOT NULL DEFAULT 'Q1(a)',
      marks REAL NOT NULL DEFAULT 5,
      statement TEXT NOT NULL,
      difficulty TEXT NOT NULL DEFAULT 'medium' CHECK(difficulty IN ('easy', 'medium', 'hard')),
      status TEXT NOT NULL DEFAULT 'unsolved' CHECK(status IN ('unsolved', 'solved', 'resolve_before_exam')),
      solve_count INTEGER NOT NULL DEFAULT 0,
      last_solved_at TEXT,
      solution_notes TEXT NOT NULL DEFAULT '',
      material_id INTEGER REFERENCES materials(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessional_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK(kind IN ('offline', 'online', 'lab_report', 'project_milestone', 'problem_set')),
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      due_date TEXT,
      status TEXT NOT NULL DEFAULT 'todo' CHECK(status IN ('todo', 'in_progress', 'submitted', 'graded')),
      weight_marks REAL,
      obtained_marks REAL,
      linked_topic_id INTEGER REFERENCES topics(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      context_meta_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS topic_youtube_classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      topic_id INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      youtube_url TEXT NOT NULL,
      video_id TEXT,
      channel_name TEXT,
      playlist_id TEXT,
      playlist_title TEXT,
      position_index INTEGER,
      source_type TEXT NOT NULL DEFAULT 'manual' CHECK(source_type IN ('manual', 'suggested', 'playlist')),
      completed INTEGER NOT NULL DEFAULT 0,
      completed_at TEXT,
      student_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS routine_slots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      term_id INTEGER NOT NULL REFERENCES terms(id) ON DELETE CASCADE,
      day_of_week TEXT NOT NULL CHECK(day_of_week IN ('Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday')),
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
      course_code_raw TEXT NOT NULL DEFAULT '',
      slot_type TEXT NOT NULL DEFAULT 'lecture' CHECK(slot_type IN ('lecture', 'sessional', 'tutorial', 'break', 'other')),
      room TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS daily_study_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_date TEXT NOT NULL UNIQUE,
      day_of_week TEXT NOT NULL,
      plan_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS feynman_checks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      topic_id INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
      student_explanation TEXT NOT NULL,
      score INTEGER NOT NULL DEFAULT 0,
      feedback_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS recall_cards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      topic_id INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
      front TEXT NOT NULL,
      back TEXT NOT NULL,
      source_type TEXT NOT NULL DEFAULT 'manual' CHECK(source_type IN ('manual', 'ai_generated')),
      last_rating TEXT NOT NULL DEFAULT 'new' CHECK(last_rating IN ('new', 'again', 'hard', 'good', 'easy')),
      interval_days REAL NOT NULL DEFAULT 0,
      review_count INTEGER NOT NULL DEFAULT 0,
      next_review_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS mistake_graveyard (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      topic_id INTEGER REFERENCES topics(id) ON DELETE SET NULL,
      question_id INTEGER REFERENCES questions(id) ON DELETE SET NULL,
      source_label TEXT NOT NULL DEFAULT '',
      mistake_type TEXT NOT NULL DEFAULT 'conceptual' CHECK(mistake_type IN ('conceptual', 'sign_algebra', 'edge_case', 'complexity_proof', 'memory_pointer', 'silly_slip')),
      what_went_wrong TEXT NOT NULL,
      correct_fix TEXT NOT NULL DEFAULT '',
      prevention_rule TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'mastered')),
      review_count INTEGER NOT NULL DEFAULT 0,
      next_review_at TEXT DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS post_eval_debriefs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      eval_type TEXT NOT NULL DEFAULT 'ct' CHECK(eval_type IN ('ct', 'lab_online', 'lab_viva', 'midterm', 'term_final', 'quiz')),
      title TEXT NOT NULL,
      eval_date TEXT NOT NULL,
      score_obtained REAL,
      score_total REAL,
      surprises TEXT NOT NULL DEFAULT '',
      time_traps TEXT NOT NULL DEFAULT '',
      followup_topics TEXT NOT NULL DEFAULT '',
      action_plan TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS topic_formulas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      topic_id INTEGER NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      formula_latex TEXT NOT NULL,
      conditions_or_notes TEXT NOT NULL DEFAULT '',
      source_material_id INTEGER REFERENCES materials(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS exam_prep_hubs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      hub_type TEXT NOT NULL CHECK(hub_type IN ('term_final', 'ct', 'lab_quiz')),
      selected_topic_ids_json TEXT NOT NULL DEFAULT '[]',
      cheat_sheet_md TEXT NOT NULL DEFAULT '',
      cheat_sheet_updated_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(course_id, hub_type)
    );

    CREATE TABLE IF NOT EXISTS model_tests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      hub_type TEXT NOT NULL CHECK(hub_type IN ('term_final', 'ct', 'lab_quiz')),
      title TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL DEFAULT 30,
      total_marks REAL NOT NULL DEFAULT 20,
      selected_topic_ids_json TEXT NOT NULL DEFAULT '[]',
      test_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS model_test_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      model_test_id INTEGER NOT NULL REFERENCES model_tests(id) ON DELETE CASCADE,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      time_spent_seconds INTEGER NOT NULL DEFAULT 0,
      student_answers_json TEXT NOT NULL DEFAULT '{}',
      solution_image_path TEXT,
      ai_feedback_json TEXT,
      score_obtained REAL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS course_tutor_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      topic_id INTEGER REFERENCES topics(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      mastery_stage TEXT NOT NULL DEFAULT 'beginner' CHECK(mastery_stage IN ('beginner', 'intermediate', 'advanced', 'exam_drill')),
      target_exam_mode TEXT NOT NULL DEFAULT 'all' CHECK(target_exam_mode IN ('all', 'term_final', 'ct', 'lab_quiz')),
      selected_material_ids_json TEXT NOT NULL DEFAULT '[]',
      last_interaction_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS course_tutor_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL REFERENCES course_tutor_sessions(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      referenced_slides TEXT NOT NULL DEFAULT '[]',
      tutor_expression TEXT NOT NULL DEFAULT 'explaining',
      tutor_gesture TEXT NOT NULL DEFAULT 'open_hands',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS today_focus_pins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_date TEXT NOT NULL,
      title TEXT NOT NULL,
      course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
      course_code TEXT NOT NULL DEFAULT '',
      priority_order INTEGER NOT NULL DEFAULT 1,
      completed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS question_solve_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      confidence TEXT NOT NULL DEFAULT 'unsure' CHECK(confidence IN ('guessing', 'unsure', 'confident')),
      outcome TEXT NOT NULL DEFAULT 'clean' CHECK(outcome IN ('clean', 'hint', 'stuck')),
      awarded_marks REAL,
      max_marks REAL,
      image_paths_json TEXT NOT NULL DEFAULT '[]',
      ai_feedback_json TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS question_doubts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      question_id INTEGER NOT NULL UNIQUE REFERENCES questions(id) ON DELETE CASCADE,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      persona TEXT NOT NULL DEFAULT 'male' CHECK(persona IN ('male', 'female')),
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'resolved')),
      messages_json TEXT NOT NULL DEFAULT '[]',
      resolved_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notification_snoozes (
      alert_key TEXT PRIMARY KEY,
      snoozed_until TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS course_archive_strategies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL UNIQUE REFERENCES courses(id) ON DELETE CASCADE,
      strategy_md TEXT NOT NULL DEFAULT '',
      instructor_notes_json TEXT NOT NULL DEFAULT '[]',
      links_json TEXT NOT NULL DEFAULT '[]',
      scanned_file_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Safe incremental column migrations for existing local SQLite databases
  const questionCols = (
    db.prepare("PRAGMA table_info(questions)").all() as Array<{ name: string }>
  ).map((c) => c.name);
  if (!questionCols.includes("eval_type")) {
    db.exec("ALTER TABLE questions ADD COLUMN eval_type TEXT NOT NULL DEFAULT 'term_final'");
  }
  if (!questionCols.includes("step_by_step_solution_md")) {
    db.exec("ALTER TABLE questions ADD COLUMN step_by_step_solution_md TEXT NOT NULL DEFAULT ''");
  }
  if (!questionCols.includes("last_confidence")) {
    db.exec("ALTER TABLE questions ADD COLUMN last_confidence TEXT");
  }
  if (!questionCols.includes("last_outcome")) {
    db.exec("ALTER TABLE questions ADD COLUMN last_outcome TEXT");
  }

  const sessionalCols = (
    db.prepare("PRAGMA table_info(sessional_items)").all() as Array<{ name: string }>
  ).map((c) => c.name);
  if (!sessionalCols.includes("edge_cases_tested")) {
    db.exec("ALTER TABLE sessional_items ADD COLUMN edge_cases_tested INTEGER NOT NULL DEFAULT 0");
  }
  if (!sessionalCols.includes("complexity_analyzed")) {
    db.exec("ALTER TABLE sessional_items ADD COLUMN complexity_analyzed INTEGER NOT NULL DEFAULT 0");
  }
  if (!sessionalCols.includes("output_verified")) {
    db.exec("ALTER TABLE sessional_items ADD COLUMN output_verified INTEGER NOT NULL DEFAULT 0");
  }
  if (!sessionalCols.includes("viva_walkthrough_done")) {
    db.exec("ALTER TABLE sessional_items ADD COLUMN viva_walkthrough_done INTEGER NOT NULL DEFAULT 0");
  }

  const attemptCols = (
    db.prepare("PRAGMA table_info(model_test_attempts)").all() as Array<{ name: string }>
  ).map((c) => c.name);
  if (!attemptCols.includes("confidence")) {
    db.exec("ALTER TABLE model_test_attempts ADD COLUMN confidence TEXT DEFAULT 'unsure'");
  }

  const tutorMsgCols = (
    db.prepare("PRAGMA table_info(course_tutor_messages)").all() as Array<{ name: string }>
  ).map((c) => c.name);
  if (!tutorMsgCols.includes("tutor_expression")) {
    db.exec(
      "ALTER TABLE course_tutor_messages ADD COLUMN tutor_expression TEXT NOT NULL DEFAULT 'explaining'"
    );
  }
  if (!tutorMsgCols.includes("tutor_gesture")) {
    db.exec(
      "ALTER TABLE course_tutor_messages ADD COLUMN tutor_gesture TEXT NOT NULL DEFAULT 'open_hands'"
    );
  }
  const topicCols = (
    db.prepare("PRAGMA table_info(topics)").all() as Array<{ name: string }>
  ).map((c) => c.name);

  if (!topicCols.includes("youtube_summary_notes")) {
    db.exec("ALTER TABLE topics ADD COLUMN youtube_summary_notes TEXT NOT NULL DEFAULT ''");
  }
  if (!topicCols.includes("youtube_summary_updated_at")) {
    db.exec("ALTER TABLE topics ADD COLUMN youtube_summary_updated_at TEXT");
  }

  const ytCols = (
    db.prepare("PRAGMA table_info(topic_youtube_classes)").all() as Array<{ name: string }>
  ).map((c) => c.name);

  if (!ytCols.includes("playlist_id")) {
    db.exec("ALTER TABLE topic_youtube_classes ADD COLUMN playlist_id TEXT");
  }
  if (!ytCols.includes("playlist_title")) {
    db.exec("ALTER TABLE topic_youtube_classes ADD COLUMN playlist_title TEXT");
  }
  if (!ytCols.includes("position_index")) {
    db.exec("ALTER TABLE topic_youtube_classes ADD COLUMN position_index INTEGER");
  }

  // Source isolation ('current_batch' vs 'senior_archive') & archive metadata migrations
  const matCols = (
    db.prepare("PRAGMA table_info(materials)").all() as Array<{ name: string }>
  ).map((c) => c.name);
  if (!matCols.includes("source_scope")) {
    db.exec("ALTER TABLE materials ADD COLUMN source_scope TEXT NOT NULL DEFAULT 'current_batch'");
  }
  if (!matCols.includes("source_label")) {
    db.exec("ALTER TABLE materials ADD COLUMN source_label TEXT NOT NULL DEFAULT ''");
  }
  if (!matCols.includes("archive_category")) {
    db.exec("ALTER TABLE materials ADD COLUMN archive_category TEXT");
  }
  if (!matCols.includes("instructor_tag")) {
    db.exec("ALTER TABLE materials ADD COLUMN instructor_tag TEXT");
  }
  if (!matCols.includes("file_hash")) {
    db.exec("ALTER TABLE materials ADD COLUMN file_hash TEXT");
  }
  if (!matCols.includes("is_workspace_link")) {
    db.exec("ALTER TABLE materials ADD COLUMN is_workspace_link INTEGER NOT NULL DEFAULT 0");
  }
  if (!matCols.includes("model_used")) {
    db.exec("ALTER TABLE materials ADD COLUMN model_used TEXT NOT NULL DEFAULT ''");
  }
  if (!matCols.includes("used_fallback")) {
    db.exec("ALTER TABLE materials ADD COLUMN used_fallback INTEGER NOT NULL DEFAULT 0");
  }

  const routineCols = (
    db.prepare("PRAGMA table_info(routine_slots)").all() as Array<{ name: string }>
  ).map((c) => c.name);
  if (!routineCols.includes("source_scope")) {
    db.exec("ALTER TABLE routine_slots ADD COLUMN source_scope TEXT NOT NULL DEFAULT 'current_batch'");
  }
  if (!routineCols.includes("source_label")) {
    db.exec("ALTER TABLE routine_slots ADD COLUMN source_label TEXT NOT NULL DEFAULT ''");
  }

  if (!questionCols.includes("source_scope")) {
    db.exec("ALTER TABLE questions ADD COLUMN source_scope TEXT NOT NULL DEFAULT 'current_batch'");
  }
  if (!questionCols.includes("source_label")) {
    db.exec("ALTER TABLE questions ADD COLUMN source_label TEXT NOT NULL DEFAULT ''");
  }
  if (!questionCols.includes("page_number")) {
    db.exec("ALTER TABLE questions ADD COLUMN page_number INTEGER");
  }
  if (!questionCols.includes("tables_md")) {
    db.exec("ALTER TABLE questions ADD COLUMN tables_md TEXT NOT NULL DEFAULT ''");
  }
  if (!questionCols.includes("figure_description")) {
    db.exec("ALTER TABLE questions ADD COLUMN figure_description TEXT NOT NULL DEFAULT ''");
  }
  if (!questionCols.includes("figure_diagram")) {
    db.exec("ALTER TABLE questions ADD COLUMN figure_diagram TEXT NOT NULL DEFAULT ''");
  }
  if (!questionCols.includes("figure_images_json")) {
    db.exec("ALTER TABLE questions ADD COLUMN figure_images_json TEXT NOT NULL DEFAULT '[]'");
  }
  if (!questionCols.includes("model_used")) {
    db.exec("ALTER TABLE questions ADD COLUMN model_used TEXT NOT NULL DEFAULT ''");
  }
  if (!questionCols.includes("used_fallback")) {
    db.exec("ALTER TABLE questions ADD COLUMN used_fallback INTEGER NOT NULL DEFAULT 0");
  }

  const modelTestCols = (
    db.prepare("PRAGMA table_info(model_tests)").all() as Array<{ name: string }>
  ).map((c) => c.name);
  if (!modelTestCols.includes("model_used")) {
    db.exec("ALTER TABLE model_tests ADD COLUMN model_used TEXT NOT NULL DEFAULT ''");
  }
  if (!modelTestCols.includes("used_fallback")) {
    db.exec("ALTER TABLE model_tests ADD COLUMN used_fallback INTEGER NOT NULL DEFAULT 0");
  }

  if (!topicCols.includes("source_scope")) {
    db.exec("ALTER TABLE topics ADD COLUMN source_scope TEXT NOT NULL DEFAULT 'current_batch'");
  }
  if (!topicCols.includes("source_label")) {
    db.exec("ALTER TABLE topics ADD COLUMN source_label TEXT NOT NULL DEFAULT ''");
  }
}

export function seedTermIntoDb(db: DatabaseSync, termDef: SeedTerm, makeActive = false): number {
  const existing = db
    .prepare("SELECT id FROM terms WHERE code = ?")
    .get(termDef.code) as { id: number } | undefined;

  if (existing) {
    if (makeActive) {
      db.prepare("UPDATE terms SET is_active = 0").run();
      db.prepare("UPDATE terms SET is_active = 1 WHERE id = ?").run(existing.id);
    }
    return existing.id;
  }

  if (makeActive) {
    db.prepare("UPDATE terms SET is_active = 0").run();
  }

  const termRes = db
    .prepare("INSERT INTO terms (code, name, is_active) VALUES (?, ?, ?)")
    .run(termDef.code, termDef.name, makeActive ? 1 : 0);
  const termId = Number(termRes.lastInsertRowid);

  const insertCourse = db.prepare(`
    INSERT INTO courses (
      term_id, code, title, type, credits, hours_per_week,
      old_equivalent, prerequisite, color, syllabus_raw
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertTopic = db.prepare(`
    INSERT INTO topics (course_id, module_group, title, description, sort_order)
    VALUES (?, ?, ?, ?, ?)
  `);

  for (const course of termDef.courses) {
    const cRes = insertCourse.run(
      termId,
      course.code,
      course.title,
      course.type,
      course.credits,
      course.hoursPerWeek,
      course.oldEquivalent,
      course.prerequisite,
      course.color,
      course.syllabusRaw
    );
    const courseId = Number(cRes.lastInsertRowid);

    course.topics.forEach((topic, idx) => {
      insertTopic.run(courseId, topic.moduleGroup, topic.title, topic.description, idx + 1);
    });
  }

  return termId;
}

export function getDb(): DatabaseSync {
  if (globalThis.__studyTrackerDb) {
    return globalThis.__studyTrackerDb;
  }

  ensureDirectories();
  const db = new DatabaseSync(DB_PATH);
  initSchema(db);

  // Seed Level 1 Term 2 automatically on first run
  const countRow = db.prepare("SELECT COUNT(*) as cnt FROM terms").get() as { cnt: number };
  if (countRow.cnt === 0) {
    const term12 = BUET_CSE_CURRICULUM.find((t) => t.code === "1-2");
    if (term12) {
      seedTermIntoDb(db, term12, true);
    }
  }

  globalThis.__studyTrackerDb = db;
  return db;
}

export function getSetting(key: string): string | null {
  const db = getDb();
  const row = db.prepare("SELECT value FROM app_settings WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : null;
}

export function setSetting(key: string, value: string): void {
  const db = getDb();
  db.prepare(
    "INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  ).run(key, value);
}

/**
 * Loads realistic BUET CSE 1-2 past Term Final questions and sessional milestones
 * so the user can immediately explore the Topic Analytics heatmap & Gap Analyzer.
 */
export function loadDemoSampleData(): { questionsAdded: number; sessionalsAdded: number } {
  const db = getDb();

  const findCourse = (code: string) =>
    db.prepare("SELECT id FROM courses WHERE code = ? LIMIT 1").get(code) as { id: number } | undefined;

  const findTopic = (courseId: number, keyword: string) =>
    db
      .prepare("SELECT id FROM topics WHERE course_id = ? AND title LIKE ? LIMIT 1")
      .get(courseId, `%${keyword}%`) as { id: number } | undefined;

  let questionsAdded = 0;
  let sessionalsAdded = 0;

  const insertQ = db.prepare(`
    INSERT INTO questions (
      course_id, topic_id, year, term_label, source_course_code,
      section_set, question_part, marks, statement, difficulty, status, solve_count, solution_notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const cse105 = findCourse("CSE 105");
  if (cse105) {
    const existingQ = db
      .prepare("SELECT COUNT(*) as cnt FROM questions WHERE course_id = ?")
      .get(cse105.id) as { cnt: number };

    if (existingQ.cnt === 0) {
      const sample105: Array<[string, number, string, string, string, string, number, string, string, string, number, string]> = [
        ["Master Theorem", 2023, "2022-23", "CSE 105", "Section A", "Q1(b)", 10, "Solve T(n) = 4T(n/2) + n² log n using recursion tree and explain why standard Master Theorem fails here.", "medium", "solved", 2, "Extended Master theorem gives Θ(n² log² n)."],
        ["Dynamic Programming", 2023, "2022-23", "CSE 105", "Section B", "Q6(a)", 14, "Given n matrices with dimensions p0..pn, write a bottom-up DP for Matrix Chain Multiplication and reconstruct the optimal parenthesization.", "hard", "unsolved", 0, ""],
        ["Dynamic Programming", 2022, "2021-22", "CSE 203", "Section B", "Q7(b)", 12, "Formulate a dynamic programming recurrence for Weighted Interval Scheduling and prove its optimal substructure.", "hard", "resolve_before_exam", 1, "Re-verify binary search p(j) table construction."],
        ["Dynamic Programming", 2021, "2020-21", "CSE 203", "Section B", "Q6(c)", 15, "Design an O(nW) DP solution for 0/1 Knapsack and show how to recover the selected item indices in O(n) time.", "medium", "unsolved", 0, ""],
        ["DFS", 2023, "2022-23", "CSE 105", "Section A", "Q3(a)", 12, "Prove that a directed graph G is a DAG if and only if a DFS of G yields no back edges. Trace discovery/finish times on the given 7-vertex graph.", "medium", "solved", 1, "Key lemma: White-path theorem & parenthesis structure."],
        ["DFS", 2022, "2021-22", "CSE 203", "Section A", "Q4(b)", 10, "Show how to find all strongly connected components (SCC) using two DFS passes and justify why processing vertices in reverse finish order works.", "hard", "unsolved", 0, ""],
        ["Heaps", 2023, "2022-23", "CSE 105", "Section A", "Q2(a)", 10, "Prove rigorously that Build-Max-Heap runs in O(n) worst-case time rather than O(n log n).", "medium", "solved", 2, "Sum over heights h of ceil(n/2^(h+1)) * O(h) <= 2n."],
        ["Lower Bound", 2022, "2021-22", "CSE 203", "Section B", "Q5(a)", 8, "Using a decision tree argument, prove that any comparison-based sorting algorithm requires Ω(n log n) comparisons in the worst case.", "easy", "solved", 1, "n! leaves => height >= log2(n!) = Ω(n log n)."],
        ["Greedy", 2023, "2022-23", "CSE 105", "Section B", "Q5(b)", 12, "Prove the greedy-choice property for Huffman coding and construct an optimal prefix code for the given 6-character frequency table.", "medium", "resolve_before_exam", 1, "Exchange argument with two lowest-frequency leaves."],
        ["Binary Search Trees", 2021, "2020-21", "CSE 203", "Section A", "Q2(c)", 10, "Trace BST deletion for a node with two children using its in-order successor, and analyze worst-case height under sorted insertions.", "easy", "solved", 1, ""],
      ];

      for (const q of sample105) {
        const t = findTopic(cse105.id, q[0]);
        insertQ.run(cse105.id, t?.id ?? null, q[1], q[2], q[3], q[4], q[5], q[6], q[7], q[8], q[9], q[10], q[11]);
        questionsAdded++;
      }

      // Mark realistic partial topic stages on CSE 105
      const markStages = db.prepare(
        "UPDATE topics SET stage_slide_reviewed = ?, stage_note_added = ?, stage_qbank_solved = ?, stage_revision_ready = ?, confidence = ? WHERE id = ?"
      );
      const tAsym = findTopic(cse105.id, "Asymptotic");
      const tMaster = findTopic(cse105.id, "Master Theorem");
      const tHeaps = findTopic(cse105.id, "Heaps");
      const tDp = findTopic(cse105.id, "Dynamic Programming");
      const tDfs = findTopic(cse105.id, "DFS");
      if (tAsym) markStages.run(1, 1, 1, 1, 5, tAsym.id);
      if (tMaster) markStages.run(1, 1, 1, 0, 4, tMaster.id);
      if (tHeaps) markStages.run(1, 1, 1, 0, 4, tHeaps.id);
      if (tDfs) markStages.run(1, 1, 0, 0, 3, tDfs.id);
      if (tDp) markStages.run(1, 0, 0, 0, 2, tDp.id);
    }
  }

  const cse107 = findCourse("CSE 107");
  if (cse107) {
    const existingQ = db
      .prepare("SELECT COUNT(*) as cnt FROM questions WHERE course_id = ?")
      .get(cse107.id) as { cnt: number };
    if (existingQ.cnt === 0) {
      const sample107: Array<[string, number, string, string, string, string, number, string, string, string, number, string]> = [
        ["Virtual Functions", 2023, "2022-23", "CSE 107", "Section A", "Q3(b)", 12, "Explain how C++ resolves virtual function calls at runtime using vptr/vtable. Predict the exact output of the given polymorphic destructor snippet.", "hard", "resolve_before_exam", 1, "Remember virtual destructor in base class prevents leak!"],
        ["Copy Semantics", 2023, "2022-23", "CSE 107", "Section A", "Q1(c)", 10, "Demonstrate the double-free bug caused by default shallow copy when a class owns a dynamic array, and write a proper copy constructor and copy assignment operator.", "medium", "solved", 2, "Check self-assignment in operator=."],
        ["Multithreading", 2023, "2022-23", "CSE 107", "Section B", "Q7(a)", 14, "Implement a thread-safe bounded Producer-Consumer queue in Java using synchronized, wait(), and notifyAll(). Explain why while-loop is preferred over if.", "hard", "unsolved", 0, ""],
        ["Networking", 2022, "2021-22", "CSE 107", "Section B", "Q8(b)", 12, "Write a multithreaded Java TCP ServerSocket handler that accepts concurrent clients and broadcasts messages to all connected sockets.", "medium", "unsolved", 0, ""],
        ["Operator Overloading", 2022, "2021-22", "CSE 107", "Section A", "Q2(b)", 10, "Why must stream insertion (operator<<) be overloaded as a non-member friend function rather than a member function? Implement it for a Complex class.", "easy", "solved", 1, ""],
      ];
      for (const q of sample107) {
        const t = findTopic(cse107.id, q[0]);
        insertQ.run(cse107.id, t?.id ?? null, q[1], q[2], q[3], q[4], q[5], q[6], q[7], q[8], q[9], q[10], q[11]);
        questionsAdded++;
      }
    }
  }

  const math143 = findCourse("MATH 143");
  if (math143) {
    const existingQ = db
      .prepare("SELECT COUNT(*) as cnt FROM questions WHERE course_id = ?")
      .get(math143.id) as { cnt: number };
    if (existingQ.cnt === 0) {
      const sample143: Array<[string, number, string, string, string, string, number, string, string, string, number, string]> = [
        ["Eigenvalues", 2023, "2022-23", "MATH 143", "Section B", "Q6(a)", 14, "Find the eigenvalues, eigenvectors, and diagonalization A = SΛS⁻¹ of the given 3×3 matrix, then compute A^10.", "medium", "unsolved", 0, ""],
        ["Least Squares", 2023, "2022-23", "MATH 143", "Section A", "Q4(a)", 12, "Apply Gram-Schmidt orthogonalization to find an orthonormal basis for the column space of A and construct the A = QR factorization.", "medium", "resolve_before_exam", 1, "Watch normalization signs carefully."],
        ["Singular Value Decomposition", 2023, "2022-23", "MATH 143", "Section B", "Q7(b)", 15, "Compute the full Singular Value Decomposition A = UΣVᵀ of a 2×3 rank-2 matrix and state the orthonormal bases for all four fundamental subspaces.", "hard", "unsolved", 0, ""],
        ["Complete Solution", 2022, "2021-22", "MATH 247", "Section A", "Q2(a)", 10, "Reduce A to RREF, identify pivot and free columns, find the basis and dimension of all four fundamental subspaces, and verify the Rank-Nullity theorem.", "easy", "solved", 2, ""],
      ];
      for (const q of sample143) {
        const t = findTopic(math143.id, q[0]);
        insertQ.run(math143.id, t?.id ?? null, q[1], q[2], q[3], q[4], q[5], q[6], q[7], q[8], q[9], q[10], q[11]);
        questionsAdded++;
      }
    }
  }

  // Sessional demo items for CSE 106, CSE 108, ME 174, CHEM 118
  const existingSess = db.prepare("SELECT COUNT(*) as cnt FROM sessional_items").get() as { cnt: number };
  if (existingSess.cnt === 0) {
    const insertS = db.prepare(`
      INSERT INTO sessional_items (course_id, kind, title, description, due_date, status, weight_marks)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const cse106 = findCourse("CSE 106");
    const cse108 = findCourse("CSE 108");
    const me174 = findCourse("ME 174");
    const chem118 = findCourse("CHEM 118");

    const futureDate = (days: number) => {
      const d = new Date();
      d.setDate(d.getDate() + days);
      return d.toISOString().slice(0, 10);
    };

    if (cse106) {
      insertS.run(cse106.id, "offline", "Offline 1: ArrayList & LinkedList ADT", "Implement array-based and doubly-linked list ADTs in C++ with O(1) push/pop.", futureDate(-3), "submitted", 10);
      insertS.run(cse106.id, "offline", "Offline 2: Stack & Queue Applications", "Expression evaluation and circular queue simulation.", futureDate(4), "in_progress", 10);
      insertS.run(cse106.id, "online", "Online 2: BST & Priority Queue Lab Test", "Timed in-lab evaluation covering BST deletion and heapify.", futureDate(10), "todo", 15);
      sessionalsAdded += 3;
    }
    if (cse108) {
      insertS.run(cse108.id, "offline", "C++ Offline 1: Custom Matrix Class (Deep Copy & Ops)", "Rule of Three + operator overloading without memory leaks.", futureDate(2), "in_progress", 15);
      insertS.run(cse108.id, "project_milestone", "Term Project Milestone 1: Proposal & Class Diagram", "JavaFX desktop app + Socket networking architecture proposal.", futureDate(14), "todo", 20);
      insertS.run(cse108.id, "project_milestone", "Term Project Milestone 2: Networking Prototype", "Working multi-client ServerSocket + JavaFX login & live state sync.", futureDate(28), "todo", 30);
      sessionalsAdded += 3;
    }
    if (me174) {
      insertS.run(me174.id, "lab_report", "Plate 3: Third-Angle Orthographic & Sectional View", "Complete orthographic front/top/side projection with full section.", futureDate(5), "todo", 10);
      sessionalsAdded += 1;
    }
    if (chem118) {
      insertS.run(chem118.id, "lab_report", "Lab Report 2: Iodometric Copper Determination", "Titration calculations, error analysis, and redox equations.", futureDate(6), "todo", 10);
      sessionalsAdded += 1;
    }
  }

  return { questionsAdded, sessionalsAdded };
}
