import type { TermFinalQuestion, Topic, TopicAnalytics } from "./types";

/**
 * Parses a BUET exam question number / sub-part such as:
 * "Q1(a)", "1(b)", "Q3 (c)(ii)", "2.b", "12" into sortable numeric + sub-part components.
 */
function parseQuestionOrderKey(partRaw: string): {
  mainNum: number;
  subPart: string;
  subSub: string;
  raw: string;
} {
  const s = (partRaw || "").trim();
  const numMatch = /(\d+)/.exec(s);
  const mainNum = numMatch ? Number(numMatch[1]) : 9999;

  // Extract sub-part letter like (a), (b), .a, b after the main number
  const afterNum = numMatch ? s.slice(numMatch.index + numMatch[0].length) : s;
  const subMatches = Array.from(afterNum.matchAll(/[a-zA-Z]+|\d+/g)).map((m) =>
    m[0].toLowerCase()
  );

  return {
    mainNum,
    subPart: subMatches[0] || "",
    subSub: subMatches[1] || "",
    raw: s.toLowerCase(),
  };
}

function sectionRank(secRaw: string): number {
  const s = (secRaw || "").toLowerCase();
  if (s.includes("section a") || s === "a") return 1;
  if (s.includes("section b") || s === "b") return 2;
  if (s.includes("ct") || s.includes("class test")) return 3;
  if (s.includes("quiz") || s.includes("lab")) return 4;
  return 5;
}

/**
 * Deterministic serial order within any topic or list:
 * Exam Year ASC -> Section (Section A before Section B) -> Question Number (Q1, Q2, Q3...) -> Sub-part ((a), (b), (c)...)
 */
export function sortQuestionsSerially(questions: TermFinalQuestion[]): TermFinalQuestion[] {
  return [...questions].sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;

    const secRankDiff = sectionRank(a.section_set) - sectionRank(b.section_set);
    if (secRankDiff !== 0) return secRankDiff;

    const secCmp = (a.section_set || "").localeCompare(b.section_set || "", undefined, {
      numeric: true,
      sensitivity: "base",
    });
    if (secCmp !== 0) return secCmp;

    const ka = parseQuestionOrderKey(a.question_part);
    const kb = parseQuestionOrderKey(b.question_part);
    if (ka.mainNum !== kb.mainNum) return ka.mainNum - kb.mainNum;
    if (ka.subPart !== kb.subPart) {
      return ka.subPart.localeCompare(kb.subPart, undefined, { numeric: true });
    }
    if (ka.subSub !== kb.subSub) {
      return ka.subSub.localeCompare(kb.subSub, undefined, { numeric: true });
    }
    if (ka.raw !== kb.raw) {
      return ka.raw.localeCompare(kb.raw, undefined, { numeric: true });
    }
    return a.id - b.id;
  });
}

export interface TopicQuestionGroup<T extends Topic | TopicAnalytics = TopicAnalytics> {
  topicId: number;
  topic: T | null;
  topicTitle: string;
  moduleGroup: string;
  questions: TermFinalQuestion[];
  totalMarks: number;
  solvedCount: number;
  resolveCount: number;
  solveRate: number;
  yearsAppeared: number[];
}

/**
 * Groups questions strictly by syllabus topic (in official syllabus order),
 * sorting questions serially inside each topic group.
 */
export function groupQuestionsByTopic<T extends Topic | TopicAnalytics>(
  questions: TermFinalQuestion[],
  topics: T[]
): Array<TopicQuestionGroup<T>> {
  const byTopicId = new Map<number, TermFinalQuestion[]>();
  const unmapped: TermFinalQuestion[] = [];

  for (const q of questions) {
    if (q.topic_id && topics.some((t) => t.id === q.topic_id)) {
      if (!byTopicId.has(q.topic_id)) byTopicId.set(q.topic_id, []);
      byTopicId.get(q.topic_id)!.push(q);
    } else {
      unmapped.push(q);
    }
  }

  const groups: Array<TopicQuestionGroup<T>> = [];

  for (const topic of topics) {
    const list = byTopicId.get(topic.id);
    if (!list || list.length === 0) continue;
    const sorted = sortQuestionsSerially(list);
    const totalMarks = sorted.reduce((s, q) => s + Number(q.marks || 0), 0);
    const solvedCount = sorted.filter((q) => q.status === "solved").length;
    const resolveCount = sorted.filter((q) => q.status === "resolve_before_exam").length;
    const yearsAppeared = Array.from(new Set(sorted.map((q) => q.year))).sort((a, b) => a - b);

    groups.push({
      topicId: topic.id,
      topic,
      topicTitle: topic.title,
      moduleGroup: topic.module_group || "Syllabus",
      questions: sorted,
      totalMarks,
      solvedCount,
      resolveCount,
      solveRate: Math.round((solvedCount / sorted.length) * 100),
      yearsAppeared,
    });
  }

  if (unmapped.length > 0) {
    const sorted = sortQuestionsSerially(unmapped);
    const totalMarks = sorted.reduce((s, q) => s + Number(q.marks || 0), 0);
    const solvedCount = sorted.filter((q) => q.status === "solved").length;
    const resolveCount = sorted.filter((q) => q.status === "resolve_before_exam").length;
    const yearsAppeared = Array.from(new Set(sorted.map((q) => q.year))).sort((a, b) => a - b);
    groups.push({
      topicId: -1,
      topic: null,
      topicTitle: "General / Unclassified",
      moduleGroup: "Other",
      questions: sorted,
      totalMarks,
      solvedCount,
      resolveCount,
      solveRate: Math.round((solvedCount / sorted.length) * 100),
      yearsAppeared,
    });
  }

  return groups;
}
