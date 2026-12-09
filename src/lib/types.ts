export type SourceScope = "current_batch" | "senior_archive";

export type ArchiveCategory =
  | "slides"
  | "tf_questions"
  | "ct_questions"
  | "offlines"
  | "onlines"
  | "quiz"
  | "practice_problems"
  | "notes"
  | "books"
  | "course_outline"
  | "course_plan"
  | "senior_review"
  | "link_list"
  | "other";

export interface CourseArchiveStrategy {
  id: number;
  course_id: number;
  strategy_md: string;
  instructor_notes: Array<{ instructor: string; summary: string; slide_count: number }>;
  links: Array<{ title: string; path: string }>;
  scanned_file_count: number;
  updated_at: string;
}

export interface Term {
  id: number;
  code: string;
  name: string;
  is_active: number;
  created_at: string;
}

export interface Course {
  id: number;
  term_id: number;
  code: string;
  title: string;
  type: "theory" | "sessional";
  credits: number;
  hours_per_week: number;
  old_equivalent: string | null;
  prerequisite: string | null;
  color: string;
  syllabus_raw: string;
  created_at: string;
}

export interface CourseWithStats extends Course {
  topic_count: number;
  slides_reviewed_count: number;
  notes_added_count: number;
  qbank_solved_count: number;
  revision_ready_count: number;
  mastery_percent: number;
  material_count: number;
  question_count: number;
  solved_question_count: number;
  pending_sessional_count: number;
}

export interface Topic {
  id: number;
  course_id: number;
  module_group: string;
  title: string;
  description: string;
  sort_order: number;
  stage_slide_reviewed: number;
  stage_note_added: number;
  stage_qbank_solved: number;
  stage_revision_ready: number;
  confidence: number;
  notes_md: string;
  youtube_summary_notes: string;
  youtube_summary_updated_at: string | null;
  source_scope?: SourceScope;
  source_label?: string;
  updated_at: string;
}

export interface TopicAnalytics extends Topic {
  material_count: number;
  question_count: number;
  solved_count: number;
  resolve_count: number;
  total_marks: number;
  years_appeared: number[];
  solve_rate: number;
  priority_score: number;
  youtube_count: number;
  youtube_completed_count: number;
  due_recall_count: number;
  total_recall_count: number;
  latest_feynman_score: number | null;
  formula_count: number;
}

export type YoutubeSourceType = "manual" | "suggested" | "playlist";

export interface TopicYoutubeClass {
  id: number;
  course_id: number;
  topic_id: number;
  title: string;
  youtube_url: string;
  video_id: string | null;
  channel_name: string | null;
  playlist_id: string | null;
  playlist_title: string | null;
  position_index: number | null;
  source_type: YoutubeSourceType;
  completed: number;
  completed_at: string | null;
  student_notes: string;
  created_at: string;
}

export interface PlaylistPreviewItem {
  title: string;
  video_id: string;
  youtube_url: string;
  channel_name: string | null;
  position_index: number;
  duration_text?: string | null;
}

export interface PlaylistPreviewResult {
  is_playlist: boolean;
  playlist_id: string | null;
  playlist_title: string | null;
  extractor: "youtube_api" | "yt_dlp" | "web_fallback" | "single_video";
  items: PlaylistPreviewItem[];
  warning?: string;
}

export interface AiYoutubeSuggestion {
  title: string;
  channel_name: string;
  youtube_url: string;
  search_query: string;
  why_it_fits: string;
  estimated_duration: string;
  content_type: "lecture" | "playlist" | "visual_intuition" | "problem_solving";
}

export interface AiYoutubeSuggestionsResult {
  suggestions: AiYoutubeSuggestion[];
  study_tip: string;
}

export type DayOfWeek =
  | "Sunday"
  | "Monday"
  | "Tuesday"
  | "Wednesday"
  | "Thursday"
  | "Friday"
  | "Saturday";

export type RoutineSlotType = "lecture" | "sessional" | "tutorial" | "break" | "other";

export interface RoutineSlot {
  id: number;
  term_id: number;
  day_of_week: DayOfWeek;
  start_time: string;
  end_time: string;
  course_id: number | null;
  course_code_raw: string;
  course_title?: string | null;
  course_color?: string | null;
  slot_type: RoutineSlotType;
  room: string;
  notes: string;
  source_scope?: SourceScope;
  source_label?: string;
  created_at: string;
}

export interface DailyStudyPlanBlock {
  time_window: string;
  course_code: string;
  title: string;
  category: "pre_class" | "post_class" | "exam_roi" | "mistake_fix" | "lab_viva" | "recall_feynman";
  priority: "critical" | "high" | "medium";
  action: string;
  duration_minutes: number;
}

export interface DailyStudyPlanPayload {
  headline: string;
  focus_summary: string;
  blocks: DailyStudyPlanBlock[];
  quick_drills: string[];
  class_prep_notes: string[];
}

export interface DailyStudyPlanRecord {
  id: number;
  plan_date: string;
  day_of_week: string;
  plan: DailyStudyPlanPayload;
  created_at: string;
  updated_at: string;
}

export interface FeynmanFeedback {
  clarity_score: number;
  verdict: string;
  strong_points: string[];
  missing_steps: string[];
  misconceptions: string[];
  edge_cases: string[];
  refined_explanation: string;
}

export interface FeynmanCheckRecord {
  id: number;
  course_id: number;
  topic_id: number;
  student_explanation: string;
  score: number;
  feedback: FeynmanFeedback;
  created_at: string;
}

export type RecallRating = "new" | "again" | "hard" | "good" | "easy";

export interface RecallCard {
  id: number;
  course_id: number;
  topic_id: number;
  topic_title?: string | null;
  front: string;
  back: string;
  source_type: "manual" | "ai_generated";
  last_rating: RecallRating;
  interval_days: number;
  review_count: number;
  next_review_at: string;
  created_at: string;
}

export type MistakeType =
  | "conceptual"
  | "sign_algebra"
  | "edge_case"
  | "complexity_proof"
  | "memory_pointer"
  | "silly_slip";

export interface MistakeEntry {
  id: number;
  course_id: number;
  topic_id: number | null;
  topic_title?: string | null;
  question_id: number | null;
  source_label: string;
  mistake_type: MistakeType;
  what_went_wrong: string;
  correct_fix: string;
  prevention_rule: string;
  status: "active" | "mastered";
  review_count: number;
  next_review_at: string | null;
  created_at: string;
}

export type EvalType = "ct" | "lab_online" | "lab_viva" | "midterm" | "term_final" | "quiz";

export interface PostEvalDebrief {
  id: number;
  course_id: number;
  eval_type: EvalType;
  title: string;
  eval_date: string;
  score_obtained: number | null;
  score_total: number | null;
  surprises: string;
  time_traps: string;
  followup_topics: string;
  action_plan: string;
  created_at: string;
}

export interface AiVivaPrompt {
  topic: string;
  prompt: string;
  key_answer_points: string[];
  examiner_follow_up: string;
  difficulty: "easy" | "medium" | "hard";
}

export interface LocalBackupInfo {
  filename: string;
  size_bytes: number;
  created_at: string;
  relative_path: string;
}

export interface TopicFormula {
  id: number;
  course_id: number;
  topic_id: number;
  topic_title?: string | null;
  title: string;
  formula_latex: string;
  conditions_or_notes: string;
  source_material_id: number | null;
  source_material_title?: string | null;
  created_at: string;
}

export type ExamHubType = "term_final" | "ct" | "lab_quiz";

export interface ExamPrepHubState {
  id: number;
  course_id: number;
  hub_type: ExamHubType;
  selected_topic_ids: number[];
  cheat_sheet_md: string;
  cheat_sheet_updated_at: string | null;
  updated_at: string;
}

export interface ModelTestQuestionItem {
  id: string;
  section: string;
  question_part: string;
  topic_title: string;
  marks: number;
  question_type: string;
  prompt: string;
  answer_key_steps: string[];
  final_answer: string;
  marking_rubric: string;
}

export interface ModelTestPayload {
  instructions: string;
  sections: Array<{
    name: string;
    description: string;
    questions: ModelTestQuestionItem[];
  }>;
}

export interface ModelTestRecord {
  id: number;
  course_id: number;
  hub_type: ExamHubType;
  title: string;
  duration_minutes: number;
  total_marks: number;
  selected_topic_ids: number[];
  test: ModelTestPayload;
  created_at: string;
}

export interface ModelTestAttemptFeedback {
  estimated_score: number;
  total_marks: number;
  overall_feedback: string;
  strengths: string[];
  mistakes_to_log: string[];
  question_reviews: Array<{
    question_ref: string;
    verdict: "correct" | "partial" | "incorrect";
    marks_awarded: number;
    max_marks: number;
    feedback: string;
    key_correction: string;
  }>;
}

export interface ModelTestAttemptRecord {
  id: number;
  model_test_id: number;
  course_id: number;
  time_spent_seconds: number;
  student_answers: Record<string, string>;
  solution_image_path: string | null;
  ai_feedback: ModelTestAttemptFeedback | null;
  score_obtained: number | null;
  confidence?: ConfidenceLevel | null;
  created_at: string;
}

export type TutorMasteryStage = "beginner" | "intermediate" | "advanced" | "exam_drill";
export type TutorTargetExamMode = "all" | "term_final" | "ct" | "lab_quiz";
export type TutorExpression =
  | "idle"
  | "thinking"
  | "explaining"
  | "pointing_rule"
  | "encouraging"
  | "quiz_mode";

export interface CourseTutorSession {
  id: number;
  course_id: number;
  topic_id: number | null;
  topic_title?: string | null;
  title: string;
  mastery_stage: TutorMasteryStage;
  target_exam_mode: TutorTargetExamMode;
  selected_material_ids: number[];
  last_interaction_id: string | null;
  message_count?: number;
  created_at: string;
  updated_at: string;
}

export interface CourseTutorMessage {
  id: number;
  session_id: number;
  role: "user" | "assistant";
  content: string;
  referenced_slides: string[];
  tutor_expression: TutorExpression;
  tutor_gesture: string;
  model_used?: string;
  fallback_used?: boolean;
  created_at: string;
}

export interface TodayFocusPin {
  id: number;
  plan_date: string;
  title: string;
  course_id: number | null;
  course_code: string;
  priority_order: number;
  completed: number;
  created_at: string;
}

export interface GlobalSearchResult {
  id: string;
  category: "topic" | "material" | "youtube" | "formula" | "question" | "debrief";
  title: string;
  snippet: string;
  course_id: number;
  course_code: string;
  target_tab: string;
  meta: string;
}

export interface AppNotification {
  key: string;
  severity: "urgent" | "warning" | "info" | "success";
  category: "routine" | "deadline" | "mistake" | "progress" | "calibration";
  title: string;
  detail: string;
  course_id?: number | null;
  target_view: "overview" | "routine" | "sessionals" | "course";
  target_tab?: string;
}

export interface HandwrittenGradeResult {
  awarded_marks: number;
  max_marks: number;
  suggested_outcome: SolveOutcome;
  summary: string;
  step_by_step_feedback: string[];
  mistakes_found: string[];
  improvement_tip: string;
}

export interface QuestionSolveLog {
  id: number;
  question_id: number;
  course_id: number;
  question_part?: string;
  question_statement?: string;
  topic_title?: string | null;
  confidence: ConfidenceLevel;
  outcome: SolveOutcome;
  awarded_marks: number | null;
  max_marks: number | null;
  image_paths: string[];
  ai_feedback: HandwrittenGradeResult | null;
  notes: string;
  created_at: string;
}

export type AnimePersona = "male" | "female";
export type AnimeNerdExpression =
  | "thinking"
  | "explaining"
  | "focused_glasses"
  | "encouraging"
  | "checking_understanding";

export interface QuestionDoubtMessage {
  role: "user" | "assistant";
  content: string;
  expression?: AnimeNerdExpression;
  model_used?: string;
  fallback_used?: boolean;
  created_at: string;
}

export interface QuestionDoubtThread {
  id: number;
  question_id: number;
  course_id: number;
  persona: AnimePersona;
  status: "open" | "resolved";
  messages: QuestionDoubtMessage[];
  resolved_at: string | null;
  updated_at: string;
}

export type MaterialKind =
  | "slide"
  | "handwritten_note"
  | "question_paper"
  | "book_ref"
  | "solution";

export interface Material {
  id: number;
  course_id: number;
  topic_id: number | null;
  topic_title?: string | null;
  title: string;
  kind: MaterialKind;
  lecture_number: string | null;
  version_tag: string | null;
  file_path: string;
  mime_type: string;
  file_size: number;
  ai_summary: string | null;
  ai_tags_json: string | null;
  source_scope?: SourceScope;
  source_label?: string;
  archive_category?: ArchiveCategory | null;
  instructor_tag?: string | null;
  file_hash?: string | null;
  is_workspace_link?: number;
  model_used?: string;
  used_fallback?: number;
  created_at: string;
}

export type QuestionDifficulty = "easy" | "medium" | "hard";
export type QuestionStatus = "unsolved" | "solved" | "resolve_before_exam";
export type QuestionEvalType = "term_final" | "ct" | "lab_quiz";
export type ConfidenceLevel = "guessing" | "unsure" | "confident";
export type SolveOutcome = "clean" | "hint" | "stuck";

export interface TermFinalQuestion {
  id: number;
  course_id: number;
  topic_id: number | null;
  topic_title?: string | null;
  eval_type?: QuestionEvalType;
  year: number;
  term_label: string;
  source_course_code: string;
  section_set: string;
  question_part: string;
  marks: number;
  statement: string;
  difficulty: QuestionDifficulty;
  status: QuestionStatus;
  solve_count: number;
  last_solved_at: string | null;
  solution_notes: string;
  step_by_step_solution_md?: string;
  last_confidence?: ConfidenceLevel | null;
  last_outcome?: SolveOutcome | null;
  page_number?: number | null;
  tables_md?: string;
  figure_description?: string;
  figure_diagram?: string;
  figure_images_json?: string;
  figure_images?: string[];
  model_used?: string;
  used_fallback?: number;
  source_scope?: SourceScope;
  source_label?: string;
  material_id: number | null;
  created_at: string;
}

export type SessionalKind =
  | "offline"
  | "online"
  | "lab_report"
  | "project_milestone"
  | "problem_set";

export type SessionalStatus = "todo" | "in_progress" | "submitted" | "graded";

export interface SessionalItem {
  id: number;
  course_id: number;
  course_code?: string;
  course_title?: string;
  course_color?: string;
  kind: SessionalKind;
  title: string;
  description: string;
  due_date: string | null;
  status: SessionalStatus;
  weight_marks: number | null;
  obtained_marks: number | null;
  linked_topic_id: number | null;
  edge_cases_tested?: number;
  complexity_analyzed?: number;
  output_verified?: number;
  viva_walkthrough_done?: number;
  created_at: string;
}

export interface ChatMessage {
  id: number;
  course_id: number;
  role: "user" | "assistant";
  content: string;
  context_meta_json: string | null;
  created_at: string;
}

export interface AiIngestResult {
  summary: string;
  suggested_title: string;
  suggested_lecture_number: string | null;
  suggested_version_tag: string | null;
  matched_topic_ids: number[];
  matched_topic_names: string[];
  key_concepts: string[];
  extracted_questions?: Array<{
    section_set: string;
    question_part: string;
    marks: number;
    statement: string;
    matched_topic_id: number | null;
    difficulty: QuestionDifficulty;
    year: number | null;
    source_course_code: string | null;
  }>;
}

export interface AiNoteCheckResult {
  overall_assessment: string;
  accuracy_score: number;
  correct_steps: string[];
  issues: Array<{
    severity: "critical" | "warning" | "minor";
    location: string;
    problem: string;
    correction: string;
  }>;
  missing_edge_cases: string[];
  exam_tips: string[];
}

export interface AiGapAnalysisResult {
  executive_summary: string;
  priority_order: Array<{
    rank: number;
    topic_id: number | null;
    topic_title: string;
    urgency: "critical" | "high" | "medium";
    rationale: string;
    recommended_action: string;
    estimated_hours: number;
  }>;
  repeated_patterns: string[];
  quick_wins: string[];
}
