"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Flame,
  FlaskConical,
  FolderOpen,
  FolderSearch,
  GraduationCap,
  LayoutDashboard,
  Menu,
  Plus,
  Settings,
  Smartphone,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import { DedicatedCourseTutor } from "./DedicatedCourseTutor";
import { ExamPrepHub } from "./ExamPrepHub";
import { ExamTriageDebrief } from "./ExamTriageDebrief";
import { GeminiPanel } from "./GeminiPanel";
import { GlobalNotificationBar } from "./GlobalNotificationBar";
import { GlobalSearchBar } from "./GlobalSearchBar";
import { LiveRoutineBar } from "./LiveRoutineBar";
import { MaterialVault } from "./MaterialVault";
import { QuestionBankAnalytics } from "./QuestionBankAnalytics";
import { RoutinePlanner } from "./RoutinePlanner";
import { SessionalBoard } from "./SessionalBoard";
import { SettingsModal } from "./SettingsModal";
import { SyllabusHub } from "./SyllabusHub";
import { TodayTopThree } from "./TodayTopThree";
import type {
  AppNotification,
  ChatMessage,
  Course,
  CourseArchiveStrategy,
  CourseWithStats,
  DailyStudyPlanRecord,
  FeynmanCheckRecord,
  GlobalSearchResult,
  Material,
  MistakeEntry,
  PostEvalDebrief,
  QuestionSolveLog,
  RecallCard,
  RoutineSlot,
  SessionalItem,
  Term,
  TermFinalQuestion,
  TodayFocusPin,
  TopicAnalytics,
  TopicFormula,
  TopicYoutubeClass,
} from "@/lib/types";

interface OverviewData {
  terms: Term[];
  activeTerm: Term | null;
  courses: CourseWithStats[];
  upcomingSessionals: SessionalItem[];
  routineSlots: RoutineSlot[];
  todayPlan: DailyStudyPlanRecord | null;
  focusPins?: TodayFocusPin[];
  availableCatalogTerms: Array<{ code: string; name: string; courseCount: number }>;
  geminiConfigured: boolean;
  geminiModel: string;
  includeSeniorArchiveInAi?: boolean;
  seniorArchiveCount?: number;
}

interface CourseDetailData {
  course: Course;
  topics: TopicAnalytics[];
  materials: Material[];
  questions: TermFinalQuestion[];
  solveLogs?: QuestionSolveLog[];
  sessionals: SessionalItem[];
  youtubeClasses: TopicYoutubeClass[];
  feynmanChecks: FeynmanCheckRecord[];
  recallCards: RecallCard[];
  mistakes: MistakeEntry[];
  debriefs: PostEvalDebrief[];
  formulas: TopicFormula[];
  archiveStrategy?: CourseArchiveStrategy | null;
  includeSeniorArchiveInAi?: boolean;
  yearTrends: Array<{
    year: number;
    question_count: number;
    solved_count: number;
    total_marks: number;
    solved_marks: number;
    top_topic: string;
  }>;
  chatHistory: ChatMessage[];
}

type MainView =
  | { kind: "overview" }
  | { kind: "routine" }
  | { kind: "sessionals" }
  | { kind: "course"; courseId: number };

type CourseTab =
  | "syllabus"
  | "tutor"
  | "term_final_prep"
  | "ct_prep"
  | "lab_quiz_prep"
  | "vault"
  | "qbank"
  | "triage"
  | "sessionals"
  | "gemini";

export function StudyTrackerApp() {
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [view, setView] = useState<MainView>({ kind: "overview" });
  const [courseTab, setCourseTab] = useState<CourseTab>("syllabus");
  const [courseDetail, setCourseDetail] = useState<CourseDetailData | null>(null);
  const [jumpTopicId, setJumpTopicId] = useState<number | null>(null);
  const [jumpSerialMode, setJumpSerialMode] = useState(false);
  const [tutorLaunch, setTutorLaunch] = useState<{
    topicId: number | null;
    materialIds: number[];
    nonce: number;
  } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showAddTerm, setShowAddTerm] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loadingCourse, setLoadingCourse] = useState(false);
  const [notifSignal, setNotifSignal] = useState(0);
  const [scanningArchive, setScanningArchive] = useState(false);
  const [archiveToast, setArchiveToast] = useState<string | null>(null);

  const loadOverview = useCallback(async (termId?: number) => {
    const qs = termId ? `?termId=${termId}` : "";
    const res = await fetch(`/api/overview${qs}`, { cache: "no-store" });
    if (res.ok) {
      const data: OverviewData = await res.json();
      setOverview(data);
    }
  }, []);

  const loadCourseDetail = useCallback(async (courseId: number) => {
    setLoadingCourse(true);
    try {
      const res = await fetch(`/api/courses/${courseId}`, { cache: "no-store" });
      if (res.ok) {
        const data: CourseDetailData = await res.json();
        setCourseDetail(data);
      }
    } finally {
      setLoadingCourse(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (view.kind === "course") {
      loadCourseDetail(view.courseId);
    }
  }, [view, loadCourseDetail]);

  const refreshAll = useCallback(async () => {
    await loadOverview(overview?.activeTerm?.id);
    if (view.kind === "course") {
      await loadCourseDetail(view.courseId);
    }
    setNotifSignal((n) => n + 1);
  }, [loadOverview, loadCourseDetail, overview?.activeTerm?.id, view]);

  function navigateTo(next: MainView, tab?: CourseTab) {
    setView(next);
    if (tab) setCourseTab(tab);
    setJumpTopicId(null);
    setJumpSerialMode(false);
    setDrawerOpen(false);
  }

  function handleNotificationNavigate(alert: AppNotification) {
    if (alert.target_view === "course" && alert.course_id) {
      navigateTo(
        { kind: "course", courseId: alert.course_id },
        (alert.target_tab as CourseTab) || "syllabus"
      );
    } else if (alert.target_view === "routine") {
      navigateTo({ kind: "routine" });
    } else if (alert.target_view === "sessionals") {
      navigateTo({ kind: "sessionals" });
    } else {
      navigateTo({ kind: "overview" });
    }
  }

  function handleSearchSelect(result: GlobalSearchResult) {
    navigateTo(
      { kind: "course", courseId: result.course_id },
      (result.target_tab as CourseTab) || "syllabus"
    );
  }

  async function handleSwitchTerm(termId: number) {
    await fetch("/api/terms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "activate", termId }),
    });
    navigateTo({ kind: "overview" });
    await loadOverview(termId);
  }

  async function handleAddCatalogTerm(code: string) {
    const res = await fetch("/api/terms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add_catalog", code }),
    });
    const data = await res.json();
    setShowAddTerm(false);
    navigateTo({ kind: "overview" });
    await loadOverview(data.termId);
  }

  async function handleQuickLoadDemo() {
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "load_demo" }),
    });
    await refreshAll();
  }

  async function handleModelSwitch(modelId: string) {
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: modelId }),
    });
    await loadOverview(overview?.activeTerm?.id);
  }

  async function handleToggleSeniorArchiveInAi(next: boolean) {
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ includeSeniorArchiveInAi: next }),
    });
    await refreshAll();
  }

  async function handleQuickScanArchive(courseId?: number, runAi = true) {
    setScanningArchive(true);
    setArchiveToast(null);
    try {
      const shouldRunAi = runAi && Boolean(overview?.geminiConfigured);
      const res = await fetch("/api/resources/scan-all", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId,
          runAi: shouldRunAi,
          maxAiFiles: shouldRunAi ? 3 : 0,
          includeSenior: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.summary) {
        setArchiveToast(data.summary);
        await refreshAll();
      } else {
        setArchiveToast(data.error || "Resource scan failed.");
      }
    } finally {
      setScanningArchive(false);
    }
  }

  const theoryCourses = overview?.courses.filter((c) => c.type === "theory") || [];
  const sessionalCourses = overview?.courses.filter((c) => c.type === "sessional") || [];

  const totalTopics = overview?.courses.reduce((s, c) => s + c.topic_count, 0) || 0;
  const totalRevisionReady =
    overview?.courses.reduce((s, c) => s + c.revision_ready_count, 0) || 0;
  const totalQuestions = overview?.courses.reduce((s, c) => s + c.question_count, 0) || 0;
  const totalSolvedQuestions =
    overview?.courses.reduce((s, c) => s + c.solved_question_count, 0) || 0;
  const totalCredits =
    overview?.courses.reduce((s, c) => s + Number(c.credits || 0), 0) || 0;
  const pendingLabs =
    overview?.upcomingSessionals.filter(
      (s) => s.status === "todo" || s.status === "in_progress"
    ).length || 0;

  const mobileTitle =
    view.kind === "overview"
      ? `${overview?.activeTerm?.code || "1-2"} Overview`
      : view.kind === "routine"
      ? "Routine & Today"
      : view.kind === "sessionals"
      ? "Sessional Companion"
      : courseDetail?.course.code || "Course";

  const sidebarContent = (
    <>
      {/* Brand Header */}
      <div className="border-b border-[#e5e0d8] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#9b1c24] text-white shadow-xs">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold tracking-tight text-[#14171f]">
                BUET CSE Tracker
              </h1>
              <p className="text-[11px] font-medium text-[#8c857b]">
                Knowledge Graph Workspace
              </p>
            </div>
          </div>

          <button
            onClick={() => setDrawerOpen(false)}
            className="rounded-lg p-1.5 text-[#525866] hover:bg-[#f2efe9] lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Term Switcher */}
        <div className="mt-3.5 flex items-center gap-1.5">
          <select
            value={overview?.activeTerm?.id ?? ""}
            onChange={(e) => handleSwitchTerm(Number(e.target.value))}
            className="flex-1 rounded-xl border border-[#dcd6cc] bg-[#faf9f6] px-2.5 py-2 text-xs font-semibold text-[#14171f] focus:border-[#9b1c24] focus:outline-none"
          >
            {overview?.terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.code})
              </option>
            ))}
          </select>
          {overview && overview.availableCatalogTerms.length > 0 && (
            <button
              onClick={() => setShowAddTerm((v) => !v)}
              title="Add another BUET CSE term from booklet"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#dcd6cc] bg-[#faf9f6] text-[#525866] hover:border-[#9b1c24] hover:text-[#9b1c24]"
            >
              <Plus className="h-4 w-4" />
            </button>
          )}
        </div>

        {showAddTerm && overview && (
          <div className="mt-2 rounded-xl border border-[#e5e0d8] bg-[#faf9f6] p-2 space-y-1">
            <p className="px-1 text-[10px] font-bold uppercase text-[#8c857b]">
              Seed from Official Booklet
            </p>
            {overview.availableCatalogTerms.map((t) => (
              <button
                key={t.code}
                onClick={() => handleAddCatalogTerm(t.code)}
                className="flex w-full items-center justify-between rounded-lg px-2 py-2 text-left text-xs font-medium text-[#14171f] hover:bg-white"
              >
                <span>
                  {t.name} ({t.code})
                </span>
                <span className="font-mono text-[10px] text-[#8c857b]">
                  +{t.courseCount}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-5">
        <div className="space-y-1">
          <button
            onClick={() => navigateTo({ kind: "overview" })}
            className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
              view.kind === "overview"
                ? "bg-[#14171f] text-white"
                : "text-[#525866] hover:bg-[#f2efe9] hover:text-[#14171f]"
            }`}
          >
            <span className="flex items-center gap-2">
              <LayoutDashboard className="h-4 w-4" /> Term Overview
            </span>
            <span className="font-mono text-[10px] opacity-75">
              {totalCredits.toFixed(2)} cr
            </span>
          </button>

          <button
            onClick={() => navigateTo({ kind: "routine" })}
            className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
              view.kind === "routine"
                ? "bg-[#14171f] text-white"
                : "text-[#525866] hover:bg-[#f2efe9] hover:text-[#14171f]"
            }`}
          >
            <span className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4" /> Routine & Today
            </span>
            {overview?.routineSlots && overview.routineSlots.length > 0 && (
              <span className="font-mono text-[10px] opacity-75">
                {overview.routineSlots.length}
              </span>
            )}
          </button>

          <button
            onClick={() => navigateTo({ kind: "sessionals" })}
            className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
              view.kind === "sessionals"
                ? "bg-[#14171f] text-white"
                : "text-[#525866] hover:bg-[#f2efe9] hover:text-[#14171f]"
            }`}
          >
            <span className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4" /> Sessional Companion
            </span>
            {pendingLabs > 0 && (
              <span className="rounded-full bg-[#9b1c24] px-1.5 py-0.5 font-mono text-[10px] text-white">
                {pendingLabs}
              </span>
            )}
          </button>
        </div>

        {/* Theory Courses */}
        <div>
          <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-wider text-[#8c857b]">
            Theory Courses ({theoryCourses.length})
          </p>
          <div className="space-y-1">
            {theoryCourses.map((c) => {
              const active = view.kind === "course" && view.courseId === c.id;
              return (
                <button
                  key={c.id}
                  onClick={() => navigateTo({ kind: "course", courseId: c.id }, "syllabus")}
                  className={`group flex w-full flex-col rounded-xl px-3 py-2.5 text-left transition ${
                    active
                      ? "bg-[#9b1c24]/10 text-[#9b1c24]"
                      : "text-[#14171f] hover:bg-[#f2efe9]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 font-mono text-xs font-bold">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: c.color }}
                      />
                      {c.code}
                    </span>
                    <span className="font-mono text-[11px] text-[#8c857b]">
                      {c.mastery_percent}%
                    </span>
                  </div>
                  <span className="mt-0.5 truncate text-[11px] text-[#525866]">
                    {c.title}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sessional Courses */}
        <div>
          <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-wider text-[#8c857b]">
            Sessionals & Labs ({sessionalCourses.length})
          </p>
          <div className="space-y-1">
            {sessionalCourses.map((c) => {
              const active = view.kind === "course" && view.courseId === c.id;
              return (
                <button
                  key={c.id}
                  onClick={() => navigateTo({ kind: "course", courseId: c.id }, "sessionals")}
                  className={`flex w-full flex-col rounded-xl px-3 py-2.5 text-left transition ${
                    active
                      ? "bg-[#9b1c24]/10 text-[#9b1c24]"
                      : "text-[#14171f] hover:bg-[#f2efe9]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 font-mono text-xs font-bold">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: c.color }}
                      />
                      {c.code}
                    </span>
                    {c.pending_sessional_count > 0 && (
                      <span className="rounded-full bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800">
                        {c.pending_sessional_count} due
                      </span>
                    )}
                  </div>
                  <span className="mt-0.5 truncate text-[11px] text-[#525866]">
                    {c.title}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Bottom Gemini & Device Settings Trigger */}
      <div className="border-t border-[#e5e0d8] p-3 space-y-1.5">
        <button
          onClick={() => {
            setDrawerOpen(false);
            setSettingsOpen(true);
          }}
          className="flex w-full items-center justify-between rounded-xl border border-[#e5e0d8] bg-[#faf9f6] px-3 py-2.5 text-xs font-semibold text-[#14171f] hover:border-[#9b1c24]/40 hover:bg-white"
        >
          <span className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-[#525866]" />
            AI & iPad Sync
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
              overview?.geminiConfigured
                ? "bg-emerald-100 text-emerald-800"
                : "bg-amber-100 text-amber-800"
            }`}
          >
            {overview?.geminiConfigured ? "Gemini 4" : "Set Key"}
          </span>
        </button>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen flex-col bg-[#f8f7f4] text-[#14171f] lg:flex-row">
      {/* MOBILE & PORTRAIT IPAD TOP HEADER */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#e5e0d8] bg-white/95 px-4 py-3 backdrop-blur-md lg:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={() => setDrawerOpen(true)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#e5e0d8] bg-[#faf9f6] text-[#14171f] active:bg-[#f2efe9]"
            aria-label="Open course menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[#14171f]">{mobileTitle}</p>
            <p className="text-[11px] text-[#8c857b]">
              BUET CSE · {overview?.activeTerm?.name || "Level 1 Term 2"}
            </p>
          </div>
        </div>

        <button
          onClick={() => setSettingsOpen(true)}
          className="flex h-9 items-center gap-1.5 rounded-xl border border-[#e5e0d8] bg-[#faf9f6] px-2.5 text-xs font-semibold text-[#14171f] active:bg-[#f2efe9]"
        >
          <Smartphone className="h-4 w-4 text-[#9b1c24]" />
          <span className="hidden sm:inline">AI & Devices</span>
        </button>
      </header>

      {/* DESKTOP PERSISTENT SIDEBAR */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-72 lg:shrink-0 lg:flex-col lg:border-r lg:border-[#e5e0d8] lg:bg-white">
        {sidebarContent}
      </aside>

      {/* MOBILE / IPAD SLIDE-OVER DRAWER */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-[82vw] max-w-80 flex-col bg-white shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* MAIN CONTENT AREA */}
      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-4 py-5 pb-24 sm:px-6 md:pb-8 lg:py-7">
          {/* GLOBAL TOP NOTIFICATION BAR (across all views) */}
          <GlobalNotificationBar
            refreshSignal={notifSignal}
            onNavigate={handleNotificationNavigate}
          />

          {/* GLOBAL INSTANT SEARCH BAR (⌘K across topics, slides, YouTube, formulas, questions, debriefs) */}
          <GlobalSearchBar onSelectResult={handleSearchSelect} />

          {/* LIVE DATE / DAY / TIME & CLASS ROUTINE BAR */}
          <LiveRoutineBar
            slots={overview?.routineSlots || []}
            onOpenRoutine={() => navigateTo({ kind: "routine" })}
            onSelectCourse={(cid) => navigateTo({ kind: "course", courseId: cid }, "syllabus")}
          />

          {/* VIEW 1: TERM OVERVIEW */}
          {view.kind === "overview" && overview && (
            <div className="space-y-6 sm:space-y-7">
              <header className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#9b1c24]/10 px-3 py-1 font-mono text-[11px] font-bold text-[#9b1c24]">
                    BUET CSE · {overview.activeTerm?.name} ({overview.activeTerm?.code})
                  </span>
                  <h2 className="mt-2 text-xl font-bold tracking-tight text-[#14171f] sm:text-2xl">
                    Term Mastery Command Center
                  </h2>
                  <p className="mt-1 text-xs text-[#525866] sm:text-sm">
                    Syllabi, lecture slides, handwritten notes, past Term Final analytics, and sessional deadlines in one graph.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleQuickScanArchive(undefined, true)}
                    disabled={scanningArchive}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#9b1c24] px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#78131a] disabled:opacity-50"
                    title="Scan all local course folders & analyze unindexed slides/papers with Gemini 4 Hydrogen, propagating questions, formulas & topic links across the app"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {scanningArchive
                      ? "Scanning All Resources..."
                      : overview.seniorArchiveCount
                      ? `Scan All Resources (${overview.seniorArchiveCount} Archive)`
                      : "Scan All Resources"}
                  </button>

                  {totalQuestions === 0 && (
                    <button
                      onClick={handleQuickLoadDemo}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#9b1c24]/30 bg-white px-4 py-2 text-xs font-semibold text-[#9b1c24] shadow-xs hover:bg-[#9b1c24]/5"
                    >
                      <Database className="h-3.5 w-3.5" /> Load Sample Term Final & Lab Data
                    </button>
                  )}
                </div>
              </header>

              {archiveToast && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-950">
                  {archiveToast}
                </div>
              )}

              {/* Top KPI Strip */}
              <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                <div className="rounded-2xl border border-[#e5e0d8] bg-white p-3.5 sm:p-4 shadow-xs">
                  <p className="text-[11px] font-medium text-[#525866] sm:text-xs">
                    Atomic Topics Ready
                  </p>
                  <p className="mt-1.5 font-mono text-xl font-bold text-[#14171f] sm:text-2xl">
                    {totalRevisionReady}
                    <span className="text-xs font-normal text-[#8c857b] sm:text-sm">
                      /{totalTopics}
                    </span>
                  </p>
                  <p className="mt-1 text-[11px] text-[#8c857b]">
                    {overview.courses.length} courses ({totalCredits.toFixed(2)} cr)
                  </p>
                </div>

                <div className="rounded-2xl border border-[#e5e0d8] bg-white p-3.5 sm:p-4 shadow-xs">
                  <p className="text-[11px] font-medium text-[#525866] sm:text-xs">
                    Term Final Q-Bank
                  </p>
                  <p className="mt-1.5 font-mono text-xl font-bold text-emerald-700 sm:text-2xl">
                    {totalSolvedQuestions}
                    <span className="text-xs font-normal text-[#8c857b] sm:text-sm">
                      /{totalQuestions}
                    </span>
                  </p>
                  <p className="mt-1 text-[11px] text-[#8c857b]">Past questions solved</p>
                </div>

                <div className="rounded-2xl border border-[#e5e0d8] bg-white p-3.5 sm:p-4 shadow-xs">
                  <p className="text-[11px] font-medium text-[#525866] sm:text-xs">
                    Pending Labs
                  </p>
                  <p className="mt-1.5 font-mono text-xl font-bold text-amber-700 sm:text-2xl">
                    {pendingLabs}
                  </p>
                  <p className="mt-1 text-[11px] text-[#8c857b]">Offlines & milestones</p>
                </div>

                <div className="rounded-2xl border border-[#e5e0d8] bg-white p-3.5 sm:p-4 shadow-xs">
                  <p className="text-[11px] font-medium text-[#525866] sm:text-xs">
                    Gemini Copilot
                  </p>
                  <p className="mt-1.5 text-sm font-bold text-[#14171f] sm:text-base">
                    {overview.geminiConfigured ? "Connected" : "Offline Mode"}
                  </p>
                  <button
                    onClick={() => setSettingsOpen(true)}
                    className="mt-1 truncate text-[11px] font-semibold text-[#9b1c24] hover:underline"
                  >
                    {overview.geminiConfigured
                      ? overview.geminiModel
                      : "Plug in API key →"}
                  </button>
                </div>
              </div>

              {/* TODAY'S TOP 3 FOCUS PINS */}
              <TodayTopThree
                pins={overview.focusPins || []}
                courses={overview.courses}
                onRefresh={refreshAll}
                onJumpCourse={(cid) => navigateTo({ kind: "course", courseId: cid }, "syllabus")}
              />

              {/* Theory Courses Grid */}
              <section className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#525866]">
                  Theory Courses — 4-Stage Mastery Progress
                </h3>
                <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  {theoryCourses.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => navigateTo({ kind: "course", courseId: c.id }, "syllabus")}
                      className="group flex flex-col justify-between rounded-2xl border border-[#e5e0d8] bg-white p-4 sm:p-5 text-left shadow-xs transition active:scale-[0.99] hover:-translate-y-0.5 hover:border-[#9b1c24]/40 hover:shadow-md"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span
                            className="rounded-lg px-2.5 py-1 font-mono text-xs font-bold text-white"
                            style={{ backgroundColor: c.color }}
                          >
                            {c.code}
                          </span>
                          <span className="font-mono text-xs font-semibold text-[#8c857b]">
                            {c.credits.toFixed(2)} cr
                          </span>
                        </div>

                        <h4 className="mt-3 text-base font-bold text-[#14171f] group-hover:text-[#9b1c24]">
                          {c.title}
                        </h4>

                        {c.old_equivalent && c.old_equivalent !== c.code && (
                          <p className="mt-1 font-mono text-[11px] text-amber-800">
                            Past papers also under {c.old_equivalent}
                          </p>
                        )}
                      </div>

                      <div className="mt-5 space-y-2.5">
                        <div>
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[#525866]">Pipeline Mastery</span>
                            <span className="font-mono font-bold text-[#14171f]">
                              {c.mastery_percent}%
                            </span>
                          </div>
                          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#f2efe9]">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${c.mastery_percent}%`,
                                backgroundColor: c.color,
                              }}
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between border-t border-[#efeae2] pt-2.5 text-[11px] text-[#525866]">
                          <span>{c.topic_count} topics</span>
                          <span>{c.material_count} files</span>
                          <span>
                            {c.solved_question_count}/{c.question_count} Qs
                          </span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </section>

              {/* Sessional Courses Quick Strip (great for iPad/Phone tapping!) */}
              <section className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#525866]">
                  Sessional & Lab Courses
                </h3>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {sessionalCourses.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => navigateTo({ kind: "course", courseId: c.id }, "sessionals")}
                      className="flex flex-col justify-between rounded-2xl border border-[#e5e0d8] bg-white p-4 text-left shadow-xs transition active:scale-[0.99] hover:border-[#9b1c24]/40"
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className="rounded-lg px-2 py-0.5 font-mono text-xs font-bold text-white"
                          style={{ backgroundColor: c.color }}
                        >
                          {c.code}
                        </span>
                        <span className="font-mono text-[11px] text-[#8c857b]">
                          {c.credits.toFixed(2)} cr
                        </span>
                      </div>
                      <p className="mt-2 text-xs font-bold text-[#14171f] line-clamp-2">
                        {c.title}
                      </p>
                      <p className="mt-2 text-[11px] text-[#525866]">
                        {c.pending_sessional_count > 0
                          ? `${c.pending_sessional_count} pending tasks`
                          : "All tasks clear"}
                      </p>
                    </button>
                  ))}
                </div>
              </section>

              {/* Sessional Deadlines Preview */}
              <section className="rounded-2xl border border-[#e5e0d8] bg-white p-4 sm:p-5 shadow-xs">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-[#14171f]">
                    <CalendarClock className="h-4 w-4 text-[#9b1c24]" />
                    Upcoming Sessional Deadlines
                  </h3>
                  <button
                    onClick={() => navigateTo({ kind: "sessionals" })}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#9b1c24] hover:underline"
                  >
                    Open Board <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {overview.upcomingSessionals.length === 0 ? (
                  <p className="text-xs text-[#525866]">
                    No upcoming offlines or project milestones yet. Add them in the Sessional Companion so lab deadlines never collide with Term Final prep.
                  </p>
                ) : (
                  <div className="divide-y divide-[#efeae2]">
                    {overview.upcomingSessionals.slice(0, 5).map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="shrink-0 rounded-md px-2 py-0.5 font-mono text-[10px] font-bold text-white"
                            style={{ backgroundColor: item.course_color || "#9b1c24" }}
                          >
                            {item.course_code}
                          </span>
                          <span
                            className={`truncate ${
                              item.status === "submitted" || item.status === "graded"
                                ? "text-[#8c857b] line-through"
                                : "font-semibold text-[#14171f]"
                            }`}
                          >
                            {item.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          {item.due_date && (
                            <span className="font-mono text-[11px] text-[#525866]">
                              {item.due_date}
                            </span>
                          )}
                          <span className="rounded-full bg-[#f2efe9] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#525866]">
                            {item.status.replace("_", " ")}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* VIEW 1.5: WEEKLY ROUTINE & TODAY'S STUDY PLAN */}
          {view.kind === "routine" && overview && (
            <RoutinePlanner
              courses={overview.courses}
              slots={overview.routineSlots || []}
              todayPlan={overview.todayPlan || null}
              geminiConfigured={Boolean(overview.geminiConfigured)}
              onRefresh={refreshAll}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          )}

          {/* VIEW 2: GLOBAL SESSIONAL COMPANION */}
          {view.kind === "sessionals" && overview && (
            <div className="space-y-6">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 font-mono text-[11px] font-bold text-amber-900">
                  {overview.activeTerm?.name} · Labs & Projects
                </span>
                <h2 className="mt-2 text-xl font-bold tracking-tight text-[#14171f] sm:text-2xl">
                  Sessional & Lab Companion
                </h2>
                <p className="mt-1 text-xs text-[#525866] sm:text-sm">
                  Track CSE 106 DSA offlines, CSE 108 OOP project milestones, CHEM 118 reports, and ME 174 CAD plates alongside theory prep.
                </p>
              </div>

              <SessionalBoard
                items={overview.upcomingSessionals}
                courses={overview.courses}
                onRefresh={refreshAll}
              />
            </div>
          )}

          {/* VIEW 3: COURSE WORKSPACE */}
          {view.kind === "course" && (
            <div className="space-y-5 sm:space-y-6">
              {loadingCourse && !courseDetail ? (
                <div className="py-20 text-center text-sm text-[#8c857b]">
                  Loading course knowledge hub...
                </div>
              ) : (
                courseDetail && (
                  <>
                    {/* Course Header */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="rounded-lg px-2.5 py-1 font-mono text-xs font-bold text-white"
                            style={{ backgroundColor: courseDetail.course.color }}
                          >
                            {courseDetail.course.code}
                          </span>
                          <span className="rounded-lg bg-[#f2efe9] px-2.5 py-1 text-xs font-semibold capitalize text-[#525866]">
                            {courseDetail.course.type} · {courseDetail.course.credits.toFixed(2)} cr
                          </span>
                          {courseDetail.course.old_equivalent &&
                            courseDetail.course.old_equivalent !== courseDetail.course.code && (
                              <span className="rounded-lg bg-amber-100 px-2.5 py-1 font-mono text-xs font-semibold text-amber-900">
                                Old Code: {courseDetail.course.old_equivalent}
                              </span>
                            )}
                          {courseDetail.course.prerequisite && (
                            <span className="text-xs text-[#8c857b]">
                              Prereq: {courseDetail.course.prerequisite}
                            </span>
                          )}
                        </div>
                        <h2 className="mt-2 text-xl font-bold tracking-tight text-[#14171f] sm:text-2xl">
                          {courseDetail.course.title}
                        </h2>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleQuickScanArchive(courseDetail.course.id, true)}
                          disabled={scanningArchive}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#9b1c24]/30 bg-[#9b1c24]/5 px-3 py-1.5 text-xs font-semibold text-[#9b1c24] hover:bg-[#9b1c24]/10 disabled:opacity-50"
                          title="Scan & auto-propagate slides, questions, and formulas for this course"
                        >
                          <FolderSearch className="h-3.5 w-3.5" />
                          {scanningArchive ? "Scanning..." : "Scan All Resources"}
                        </button>
                        <span className="inline-flex items-center gap-1 rounded-xl border border-[#e5e0d8] bg-white px-3 py-1.5 text-xs font-semibold text-[#14171f]">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          {courseDetail.topics.filter((t) => t.stage_revision_ready).length}/
                          {courseDetail.topics.length} Revision Ready
                        </span>
                      </div>
                    </div>

                    {archiveToast && (
                      <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-950">
                        <span>{archiveToast}</span>
                        <button
                          type="button"
                          onClick={() => setArchiveToast(null)}
                          className="rounded p-0.5 hover:bg-amber-200/60"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}

                    {/* Swipeable Course Workspace Tabs */}
                    <div className="-mx-4 flex flex-nowrap items-center gap-1.5 overflow-x-auto border-b border-[#e5e0d8] px-4 pb-3 no-scrollbar sm:mx-0 sm:px-0">
                      {[
                        {
                          id: "syllabus",
                          label: "Syllabus",
                          fullLabel: "Syllabus Mastery",
                          icon: BookOpen,
                          count: courseDetail.topics.length,
                        },
                        {
                          id: "tutor",
                          label: "Tutor",
                          fullLabel: "Course Tutor",
                          icon: GraduationCap,
                          count: null,
                        },
                        ...(courseDetail.course.type === "theory"
                          ? [
                              {
                                id: "term_final_prep",
                                label: "Term Final",
                                fullLabel: "Term Final Prep",
                                icon: Target,
                                count: null,
                              },
                              {
                                id: "ct_prep",
                                label: "CT Prep",
                                fullLabel: "CT Prep",
                                icon: ClipboardCheck,
                                count: null,
                              },
                            ]
                          : [
                              {
                                id: "lab_quiz_prep",
                                label: "Lab Quiz",
                                fullLabel: "Lab Quiz Prep",
                                icon: ClipboardCheck,
                                count: null,
                              },
                            ]),
                        {
                          id: "vault",
                          label: "Vault",
                          fullLabel: "Material Vault",
                          icon: FolderOpen,
                          count: courseDetail.materials.length,
                        },
                        {
                          id: "qbank",
                          label: "Q-Bank",
                          fullLabel: "Q-Bank & Analytics",
                          icon: BarChart3,
                          count: courseDetail.questions.length,
                        },
                        {
                          id: "triage",
                          label: "Triage",
                          fullLabel: "Triage & Debrief",
                          icon: Flame,
                          count:
                            (courseDetail.mistakes || []).filter((m) => m.status === "active")
                              .length + (courseDetail.debriefs || []).length,
                        },
                        {
                          id: "sessionals",
                          label: "Labs",
                          fullLabel: "Labs & Offlines",
                          icon: FlaskConical,
                          count: courseDetail.sessionals.length,
                        },
                        {
                          id: "gemini",
                          label: "AI Tools",
                          fullLabel: "Note Checker & Gap AI",
                          icon: Sparkles,
                          count: null,
                        },
                      ].map((tab) => {
                        const Icon = tab.icon;
                        const active = courseTab === tab.id;
                        return (
                          <button
                            key={tab.id}
                            onClick={() => setCourseTab(tab.id as CourseTab)}
                            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-xs font-semibold transition ${
                              active
                                ? "bg-[#9b1c24] text-white shadow-xs"
                                : "border border-[#e5e0d8] bg-white text-[#525866] hover:bg-[#f2efe9] hover:text-[#14171f]"
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            <span className="sm:hidden">{tab.label}</span>
                            <span className="hidden sm:inline">{tab.fullLabel}</span>
                            {tab.count !== null && (
                              <span
                                className={`ml-0.5 rounded-md px-1.5 py-0.5 font-mono text-[10px] ${
                                  active ? "bg-white/20 text-white" : "bg-[#f2efe9] text-[#525866]"
                                }`}
                              >
                                {tab.count}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Active Tab Panel */}
                    {courseTab === "syllabus" && (
                      <SyllabusHub
                        course={courseDetail.course}
                        topics={courseDetail.topics}
                        materials={courseDetail.materials}
                        youtubeClasses={courseDetail.youtubeClasses || []}
                        feynmanChecks={courseDetail.feynmanChecks || []}
                        recallCards={courseDetail.recallCards || []}
                        formulas={courseDetail.formulas || []}
                        includeSeniorArchiveInAi={Boolean(
                          courseDetail.includeSeniorArchiveInAi ?? overview?.includeSeniorArchiveInAi
                        )}
                        onToggleSeniorInAi={handleToggleSeniorArchiveInAi}
                        geminiConfigured={Boolean(overview?.geminiConfigured)}
                        onRefresh={refreshAll}
                        onJumpToQuestions={(tid, serialMode = false) => {
                          setJumpTopicId(tid);
                          setJumpSerialMode(Boolean(serialMode));
                          setCourseTab("qbank");
                        }}
                        onTeachTopicWithResources={(tid, materialIds) => {
                          setTutorLaunch({
                            topicId: tid,
                            materialIds,
                            nonce: Date.now(),
                          });
                          setCourseTab("tutor");
                        }}
                        onOpenSettings={() => setSettingsOpen(true)}
                      />
                    )}

                    {courseTab === "tutor" && (
                      <DedicatedCourseTutor
                        course={courseDetail.course}
                        topics={courseDetail.topics}
                        materials={courseDetail.materials}
                        formulas={courseDetail.formulas || []}
                        initialTopicId={tutorLaunch?.topicId ?? null}
                        initialMaterialIds={tutorLaunch?.materialIds}
                        launchNonce={tutorLaunch?.nonce ?? 0}
                        includeSeniorArchiveInAi={Boolean(
                          courseDetail.includeSeniorArchiveInAi ?? overview?.includeSeniorArchiveInAi
                        )}
                        onToggleSeniorInAi={handleToggleSeniorArchiveInAi}
                        geminiConfigured={Boolean(overview?.geminiConfigured)}
                        onOpenSettings={() => setSettingsOpen(true)}
                      />
                    )}

                    {courseTab === "term_final_prep" &&
                      courseDetail.course.type === "theory" && (
                        <ExamPrepHub
                          key={`${courseDetail.course.id}-term_final`}
                          course={courseDetail.course}
                          hubType="term_final"
                          topics={courseDetail.topics}
                          materials={courseDetail.materials}
                          questions={courseDetail.questions}
                          mistakes={courseDetail.mistakes || []}
                          formulas={courseDetail.formulas || []}
                          includeSeniorArchiveInAi={Boolean(
                            courseDetail.includeSeniorArchiveInAi ?? overview?.includeSeniorArchiveInAi
                          )}
                          onToggleSeniorInAi={handleToggleSeniorArchiveInAi}
                          geminiConfigured={Boolean(overview?.geminiConfigured)}
                          onRefresh={refreshAll}
                          onOpenSettings={() => setSettingsOpen(true)}
                        />
                      )}

                    {courseTab === "ct_prep" &&
                      courseDetail.course.type === "theory" && (
                        <ExamPrepHub
                          key={`${courseDetail.course.id}-ct`}
                          course={courseDetail.course}
                          hubType="ct"
                          topics={courseDetail.topics}
                          materials={courseDetail.materials}
                          questions={courseDetail.questions}
                          mistakes={courseDetail.mistakes || []}
                          formulas={courseDetail.formulas || []}
                          includeSeniorArchiveInAi={Boolean(
                            courseDetail.includeSeniorArchiveInAi ?? overview?.includeSeniorArchiveInAi
                          )}
                          onToggleSeniorInAi={handleToggleSeniorArchiveInAi}
                          geminiConfigured={Boolean(overview?.geminiConfigured)}
                          onRefresh={refreshAll}
                          onOpenSettings={() => setSettingsOpen(true)}
                        />
                      )}

                    {courseTab === "lab_quiz_prep" &&
                      courseDetail.course.type === "sessional" && (
                        <ExamPrepHub
                          key={`${courseDetail.course.id}-lab_quiz`}
                          course={courseDetail.course}
                          hubType="lab_quiz"
                          topics={courseDetail.topics}
                          materials={courseDetail.materials}
                          questions={courseDetail.questions}
                          mistakes={courseDetail.mistakes || []}
                          formulas={courseDetail.formulas || []}
                          includeSeniorArchiveInAi={Boolean(
                            courseDetail.includeSeniorArchiveInAi ?? overview?.includeSeniorArchiveInAi
                          )}
                          onToggleSeniorInAi={handleToggleSeniorArchiveInAi}
                          geminiConfigured={Boolean(overview?.geminiConfigured)}
                          onRefresh={refreshAll}
                          onOpenSettings={() => setSettingsOpen(true)}
                        />
                      )}

                    {courseTab === "triage" && (
                      <ExamTriageDebrief
                        course={courseDetail.course}
                        topics={courseDetail.topics}
                        questions={courseDetail.questions}
                        mistakes={courseDetail.mistakes || []}
                        debriefs={courseDetail.debriefs || []}
                        recallCards={courseDetail.recallCards || []}
                        sessionals={courseDetail.sessionals || []}
                        solveLogs={courseDetail.solveLogs || []}
                        geminiConfigured={Boolean(overview?.geminiConfigured)}
                        onRefresh={refreshAll}
                        onOpenSettings={() => setSettingsOpen(true)}
                      />
                    )}

                    {courseTab === "vault" && (
                      <MaterialVault
                        course={courseDetail.course}
                        topics={courseDetail.topics}
                        materials={courseDetail.materials}
                        archiveStrategy={courseDetail.archiveStrategy || null}
                        includeSeniorArchiveInAi={Boolean(
                          courseDetail.includeSeniorArchiveInAi ?? overview?.includeSeniorArchiveInAi
                        )}
                        onToggleSeniorInAi={handleToggleSeniorArchiveInAi}
                        geminiConfigured={Boolean(overview?.geminiConfigured)}
                        onRefresh={refreshAll}
                        onOpenSettings={() => setSettingsOpen(true)}
                      />
                    )}

                    {courseTab === "qbank" && (
                      <QuestionBankAnalytics
                        key={`${courseDetail.course.id}-${jumpTopicId ?? "all"}-${jumpSerialMode ? "serial" : "list"}`}
                        course={courseDetail.course}
                        topics={courseDetail.topics}
                        materials={courseDetail.materials}
                        questions={courseDetail.questions}
                        yearTrends={courseDetail.yearTrends}
                        solveLogs={courseDetail.solveLogs || []}
                        includeSeniorArchiveInAi={Boolean(
                          courseDetail.includeSeniorArchiveInAi ?? overview?.includeSeniorArchiveInAi
                        )}
                        onToggleSeniorInAi={handleToggleSeniorArchiveInAi}
                        geminiConfigured={Boolean(overview?.geminiConfigured)}
                        initialTopicFilter={jumpTopicId}
                        initialSerialMode={jumpSerialMode}
                        onRefresh={refreshAll}
                        onOpenSettings={() => setSettingsOpen(true)}
                      />
                    )}

                    {courseTab === "sessionals" && (
                      <SessionalBoard
                        items={courseDetail.sessionals}
                        courses={overview?.courses || [courseDetail.course]}
                        fixedCourseId={courseDetail.course.id}
                        onRefresh={refreshAll}
                      />
                    )}

                    {courseTab === "gemini" && (
                      <GeminiPanel
                        course={courseDetail.course}
                        topics={courseDetail.topics}
                        materials={courseDetail.materials}
                        chatHistory={courseDetail.chatHistory}
                        geminiConfigured={Boolean(overview?.geminiConfigured)}
                        geminiModel={overview?.geminiModel || "gemini-4-hydrogen"}
                        onModelChange={handleModelSwitch}
                        onRefresh={refreshAll}
                        onOpenSettings={() => setSettingsOpen(true)}
                      />
                    )}
                  </>
                )
              )}
            </div>
          )}
        </div>
      </main>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-[#e5e0d8] bg-white/95 px-2 pt-2 pb-safe backdrop-blur-md md:hidden">
        <button
          onClick={() => navigateTo({ kind: "overview" })}
          className={`flex flex-col items-center gap-0.5 rounded-xl px-2.5 py-1 text-[10px] font-semibold ${
            view.kind === "overview" ? "text-[#9b1c24]" : "text-[#525866]"
          }`}
        >
          <LayoutDashboard className="h-5 w-5" />
          Overview
        </button>

        <button
          onClick={() => navigateTo({ kind: "routine" })}
          className={`flex flex-col items-center gap-0.5 rounded-xl px-2.5 py-1 text-[10px] font-semibold ${
            view.kind === "routine" ? "text-[#9b1c24]" : "text-[#525866]"
          }`}
        >
          <CalendarDays className="h-5 w-5" />
          Routine
        </button>

        <button
          onClick={() => setDrawerOpen(true)}
          className={`flex flex-col items-center gap-0.5 rounded-xl px-2.5 py-1 text-[10px] font-semibold ${
            view.kind === "course" ? "text-[#9b1c24]" : "text-[#525866]"
          }`}
        >
          <BookOpen className="h-5 w-5" />
          Courses
        </button>

        <button
          onClick={() => navigateTo({ kind: "sessionals" })}
          className={`relative flex flex-col items-center gap-0.5 rounded-xl px-3 py-1 text-[10px] font-semibold ${
            view.kind === "sessionals" ? "text-[#9b1c24]" : "text-[#525866]"
          }`}
        >
          <FlaskConical className="h-5 w-5" />
          Labs
          {pendingLabs > 0 && (
            <span className="absolute right-1.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#9b1c24] px-1 font-mono text-[9px] text-white">
              {pendingLabs}
            </span>
          )}
        </button>

        <button
          onClick={() => setSettingsOpen(true)}
          className="flex flex-col items-center gap-0.5 rounded-xl px-3 py-1 text-[10px] font-semibold text-[#525866]"
        >
          <Settings className="h-5 w-5" />
          Settings
        </button>
      </nav>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onUpdated={refreshAll}
      />
    </div>
  );
}
