import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getDb, WORKSPACE_ROOT } from "./db";
import type { ArchiveCategory, Course, MaterialKind, Topic } from "./types";

const COURSE_FOLDER_PATTERNS: Array<{ courseCode: string; matchRe: RegExp }> = [
  { courseCode: "CHEM 113", matchRe: /^CHEM[-_\s]?113(?![0-9])/i },
  { courseCode: "CHEM 118", matchRe: /^CHEM[-_\s]?118(?![0-9])/i },
  { courseCode: "CSE 105", matchRe: /^CSE[-_\s]?105(?![0-9])/i },
  { courseCode: "CSE 106", matchRe: /^CSE[-_\s]?106(?![0-9])/i },
  { courseCode: "CSE 107", matchRe: /^CSE[-_\s]?107(?![0-9])/i },
  { courseCode: "CSE 108", matchRe: /^CSE[-_\s]?108(?![0-9])/i },
  { courseCode: "MATH 143", matchRe: /^MATH[-_\s]?143(?![0-9])/i },
  { courseCode: "ME 165", matchRe: /^ME[-_\s]?165(?![0-9])/i },
  { courseCode: "ME 174", matchRe: /^ME[-_\s]?174(?![0-9])/i },
];

const INSTRUCTOR_PATTERNS: Array<{ tag: string; re: RegExp }> = [
  { tag: "ABS", re: /\bABS\b/i },
  { tag: "MDMI", re: /\bMDMI\b/i },
  { tag: "MNM", re: /\bMNM\b/i },
  { tag: "MMFZ", re: /\bMMFZ\b/i },
  { tag: "KMS", re: /\bKMS\b/i },
  { tag: "ADR", re: /\bADR\b/i },
  { tag: "Ayesha Ma'am", re: /ayesha\s*ma['’_ ]?am/i },
  { tag: "MH Sir", re: /\bMH\s*Sir\b/i },
  { tag: "Hossain Sir", re: /\bHossain\s*Sir\b/i },
  { tag: "Malek Sir", re: /\bMalek\s*Sir\b/i },
  { tag: "Nahid Sir", re: /\bNahid\s*Sir\b/i },
  { tag: "Ratul Sir", re: /\bRatul\s*Sir\b/i },
  { tag: "Sadia Ma'am", re: /sadia\s*ma['’_ ]?am/i },
];

const SUPPORTED_EXT_MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".ppt": "application/vnd.ms-powerpoint",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".doc": "application/msword",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".heic": "image/heic",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".cpp": "text/plain",
  ".c": "text/plain",
  ".h": "text/plain",
  ".hpp": "text/plain",
  ".java": "text/plain",
  ".py": "text/plain",
  ".dwg": "application/acad",
  ".dwt": "application/acad",
  ".zip": "application/zip",
};

function detectCourseCodeFromDirName(dirName: string): string | null {
  for (const entry of COURSE_FOLDER_PATTERNS) {
    if (entry.matchRe.test(dirName.trim())) {
      return entry.courseCode;
    }
  }
  return null;
}

function detectInstructorTag(relPath: string): string | null {
  for (const p of INSTRUCTOR_PATTERNS) {
    if (p.re.test(relPath)) return p.tag;
  }
  return null;
}

function classifyArchiveFile(relPath: string, fileName: string): {
  archiveCategory: ArchiveCategory;
  materialKind: MaterialKind;
} {
  const lowerPath = relPath.toLowerCase();
  const lowerName = fileName.toLowerCase();

  if (/course\s*review/i.test(lowerName)) {
    return { archiveCategory: "senior_review", materialKind: "handwritten_note" };
  }
  if (/course\s*outline|instruction\s*sheet/i.test(lowerName)) {
    return { archiveCategory: "course_outline", materialKind: "slide" };
  }
  if (/course\s*plan/i.test(lowerName)) {
    return { archiveCategory: "course_plan", materialKind: "slide" };
  }
  if (/playlists?\s*and\s*links?|links?\.docx|visualization\s*tools|playlists?\(/i.test(lowerPath)) {
    return { archiveCategory: "link_list", materialKind: "book_ref" };
  }
  if (/\/ct\s*questions?\//i.test(lowerPath) || /\bct\s*\d/i.test(lowerName)) {
    return { archiveCategory: "ct_questions", materialKind: "question_paper" };
  }
  if (/\/tf\s*questions?\//i.test(lowerPath) || /question\s*banks?\//i.test(lowerPath) || /\btfqb\b|\bqb\b/i.test(lowerName)) {
    const isSol = /solve|solution/i.test(lowerName) || /\/solutions?\//i.test(lowerPath);
    return {
      archiveCategory: "tf_questions",
      materialKind: isSol ? "solution" : "question_paper",
    };
  }
  if (/\/offlines?\//i.test(lowerPath) || /\/assignment/i.test(lowerPath)) {
    return { archiveCategory: "offlines", materialKind: "question_paper" };
  }
  if (/\/onlines?\//i.test(lowerPath)) {
    return { archiveCategory: "onlines", materialKind: "question_paper" };
  }
  if (/\/quiz\//i.test(lowerPath) || /lab\s*viva|viva|lab\s*quiz|mid\s*quiz|final\s*quiz/i.test(lowerPath)) {
    return { archiveCategory: "quiz", materialKind: "question_paper" };
  }
  if (/practice\s*problems?/i.test(lowerPath)) {
    return { archiveCategory: "practice_problems", materialKind: "question_paper" };
  }
  if (/\/books?\//i.test(lowerPath) || /handbook/i.test(lowerName)) {
    return { archiveCategory: "books", materialKind: "book_ref" };
  }
  if (/\/slides?\b/i.test(lowerPath) || /\bslides?\b/i.test(lowerName)) {
    return { archiveCategory: "slides", materialKind: "slide" };
  }
  if (/\/notes?\//i.test(lowerPath) || /class\s*note|exp\s*summar/i.test(lowerName)) {
    return { archiveCategory: "notes", materialKind: "handwritten_note" };
  }
  if (/\/reports?\//i.test(lowerPath) || /\/drawings?\//i.test(lowerPath) || /\/sheets?\//i.test(lowerPath) || /\/autocad\//i.test(lowerPath)) {
    return { archiveCategory: "practice_problems", materialKind: "solution" };
  }
  if (/\/solutions?\//i.test(lowerPath) || /\bsolution\b/i.test(lowerName)) {
    return { archiveCategory: "practice_problems", materialKind: "solution" };
  }

  return { archiveCategory: "other", materialKind: "book_ref" };
}

function computeFastFileHash(fullPath: string, size: number): string {
  const hash = crypto.createHash("sha256");
  hash.update(`size:${size}:`);
  if (size <= 262_144) {
    hash.update(fs.readFileSync(fullPath));
    return hash.digest("hex");
  }
  const fd = fs.openSync(fullPath, "r");
  try {
    const head = Buffer.alloc(65_536);
    const tail = Buffer.alloc(65_536);
    fs.readSync(fd, head, 0, 65_536, 0);
    fs.readSync(fd, tail, 0, 65_536, Math.max(0, size - 65_536));
    hash.update(head);
    hash.update(tail);
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest("hex");
}

function guessTopicId(fileName: string, relPath: string, topics: Topic[]): number | null {
  const hay = `${fileName} ${relPath}`.toLowerCase().replace(/[_\-./]/g, " ");
  let bestId: number | null = null;
  let bestScore = 0;

  for (const t of topics) {
    const words = `${t.title} ${t.module_group}`
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !["and", "the", "for", "with", "into", "from", "basic", "introduction"].includes(w));

    let score = 0;
    for (const w of words) {
      if (hay.includes(w)) score += w.length >= 6 ? 3 : 2;
    }
    if (score > bestScore && score >= 4) {
      bestScore = score;
      bestId = t.id;
    }
  }
  return bestId;
}

function extractLectureNumber(fileName: string): string | null {
  const m =
    /(?:^|[\s_-])(?:lec(?:ture)?\s*0*(\d+)|^0*(\d{1,2})\s+[A-Za-z])/i.exec(fileName);
  const num = m?.[1] || m?.[2];
  return num ? `Lec ${num.padStart(2, "0")}` : null;
}

export interface CourseScanSummary {
  courseCode: string;
  courseId: number;
  folderName: string;
  added: number;
  skippedDuplicates: number;
  totalSeniorFiles: number;
  instructors: string[];
  categories: Record<string, number>;
}

export interface ArchiveScanReport {
  scannedAt: string;
  coursesScanned: number;
  totalAdded: number;
  totalSkippedDuplicates: number;
  totalSeniorArchiveFiles: number;
  courses: CourseScanSummary[];
}

export function scanLocalSeniorArchiveFolders(): ArchiveScanReport {
  const db = getDb();

  const activeTerm = db
    .prepare("SELECT id FROM terms WHERE is_active = 1 LIMIT 1")
    .get() as { id: number } | undefined;

  if (!activeTerm) {
    return {
      scannedAt: new Date().toISOString(),
      coursesScanned: 0,
      totalAdded: 0,
      totalSkippedDuplicates: 0,
      totalSeniorArchiveFiles: 0,
      courses: [],
    };
  }

  const courses = db
    .prepare("SELECT * FROM courses WHERE term_id = ?")
    .all(activeTerm.id) as unknown as Course[];
  const courseByCode = new Map<string, Course>();
  for (const c of courses) {
    courseByCode.set(c.code.toUpperCase(), c);
  }

  const rootEntries = fs
    .readdirSync(WORKSPACE_ROOT, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith("."));

  const insertMat = db.prepare(`
    INSERT INTO materials (
      course_id, topic_id, title, kind, lecture_number, version_tag,
      file_path, mime_type, file_size, ai_summary,
      source_scope, source_label, archive_category, instructor_tag, file_hash, is_workspace_link
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'senior_archive', ?, ?, ?, ?, 1)
  `);

  const courseReports: CourseScanSummary[] = [];
  let totalAdded = 0;
  let totalSkipped = 0;

  for (const entry of rootEntries) {
    const matchedCode = detectCourseCodeFromDirName(entry.name);
    if (!matchedCode) continue;

    const course = courseByCode.get(matchedCode.toUpperCase());
    if (!course) continue;

    const courseTopics = db
      .prepare("SELECT * FROM topics WHERE course_id = ? ORDER BY sort_order ASC")
      .all(course.id) as unknown as Topic[];

    // Existing dedup indexes for this course
    const existingRows = db
      .prepare("SELECT file_path, file_hash FROM materials WHERE course_id = ?")
      .all(course.id) as Array<{ file_path: string; file_hash: string | null }>;

    const existingPaths = new Set(existingRows.map((r) => r.file_path));
    const existingHashes = new Set(existingRows.map((r) => r.file_hash).filter(Boolean));

    let added = 0;
    let skippedDuplicates = 0;

    const courseRoot = path.join(WORKSPACE_ROOT, entry.name);

    const walkFolder = (dir: string) => {
      const items = fs.readdirSync(dir, { withFileTypes: true });
      for (const item of items) {
        if (item.name.startsWith(".") || item.name.startsWith("~$") || item.name === "__MACOSX") {
          continue;
        }
        const full = path.join(dir, item.name);
        if (item.isDirectory()) {
          // Guard: Skip accidental nested folders belonging to a DIFFERENT course (e.g. MATH143 inside ME174)
          const nestedCourseCode = detectCourseCodeFromDirName(item.name);
          if (nestedCourseCode && nestedCourseCode.toUpperCase() !== course.code.toUpperCase()) {
            continue;
          }
          walkFolder(full);
          continue;
        }

        const ext = path.extname(item.name).toLowerCase();
        const mimeType = SUPPORTED_EXT_MIME[ext];
        if (!mimeType) continue;

        const relPath = path.relative(WORKSPACE_ROOT, full).split(path.sep).join("/");
        if (existingPaths.has(relPath)) {
          skippedDuplicates++;
          continue;
        }

        const stat = fs.statSync(full);
        if (stat.size === 0) continue;

        const fileHash = computeFastFileHash(full, stat.size);
        if (existingHashes.has(fileHash)) {
          skippedDuplicates++;
          continue;
        }

        const { archiveCategory, materialKind } = classifyArchiveFile(relPath, item.name);
        const instructorTag = detectInstructorTag(relPath);
        const topicId =
          archiveCategory === "slides" || archiveCategory === "notes" || archiveCategory === "practice_problems"
            ? guessTopicId(item.name, relPath, courseTopics)
            : null;
        const lectureNumber = archiveCategory === "slides" ? extractLectureNumber(item.name) : null;
        const cleanTitle = item.name.replace(/\.[^.]+$/, "");
        const sourceLabel = instructorTag
          ? `Senior Archive · ${instructorTag}`
          : `Senior Archive · ${entry.name}`;

        insertMat.run(
          course.id,
          topicId,
          cleanTitle,
          materialKind,
          lectureNumber,
          "senior-archive",
          relPath,
          mimeType,
          stat.size,
          null,
          sourceLabel,
          archiveCategory,
          instructorTag,
          fileHash
        );

        existingPaths.add(relPath);
        existingHashes.add(fileHash);
        added++;
      }
    };

    walkFolder(courseRoot);

    // Aggregate course archive metadata & build baseline strategy summary (without overwriting Gemini strategy)
    const seniorMats = db
      .prepare(
        `SELECT title, file_path, archive_category, instructor_tag
         FROM materials
         WHERE course_id = ? AND source_scope = 'senior_archive'`
      )
      .all(course.id) as Array<{
      title: string;
      file_path: string;
      archive_category: string | null;
      instructor_tag: string | null;
    }>;

    const catCounts: Record<string, number> = {};
    const instCounts = new Map<string, number>();
    const linkItems: Array<{ title: string; path: string }> = [];
    const reviewTitles: string[] = [];
    const outlineTitles: string[] = [];

    for (const m of seniorMats) {
      const cat = m.archive_category || "other";
      catCounts[cat] = (catCounts[cat] || 0) + 1;
      if (m.instructor_tag) {
        instCounts.set(m.instructor_tag, (instCounts.get(m.instructor_tag) || 0) + 1);
      }
      if (cat === "link_list") {
        linkItems.push({ title: m.title, path: m.file_path });
      }
      if (cat === "senior_review") reviewTitles.push(m.title);
      if (cat === "course_outline" || cat === "course_plan") outlineTitles.push(m.title);
    }

    const instructorNotes = Array.from(instCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([instructor, count]) => ({
        instructor,
        slide_count: count,
        summary: `${count} senior archive file(s) tagged under ${instructor} in ${entry.name}.`,
      }));

    const existingStrat = db
      .prepare("SELECT id, strategy_md FROM course_archive_strategies WHERE course_id = ?")
      .get(course.id) as { id: number; strategy_md: string } | undefined;

    const baselineMd = [
      `### ${course.code} Senior Archive Index (${seniorMats.length} files)`,
      instructorNotes.length > 0
        ? `- **Detected Instructors:** ${instructorNotes.map((i) => `${i.instructor} (${i.slide_count})`).join(", ")}`
        : "- **Detected Instructors:** General department archive",
      reviewTitles.length > 0 ? `- **Senior Course Reviews:** ${reviewTitles.join(", ")}` : null,
      outlineTitles.length > 0 ? `- **Outlines & Plans:** ${outlineTitles.join(", ")}` : null,
      `- **Breakdown:** ${Object.entries(catCounts)
        .map(([k, v]) => `${k.replace("_", " ")}: ${v}`)
        .join(" · ")}`,
      `Click **Synthesize Teacher-Style Strategy (Gemini 4 Hydrogen)** to extract detailed grading strategies and teacher tips from these senior review/outline PDFs.`,
    ]
      .filter(Boolean)
      .join("\n");

    if (!existingStrat) {
      db.prepare(
        `INSERT INTO course_archive_strategies (course_id, strategy_md, instructor_notes_json, links_json, scanned_file_count, updated_at)
         VALUES (?, ?, ?, ?, ?, datetime('now'))`
      ).run(
        course.id,
        baselineMd,
        JSON.stringify(instructorNotes),
        JSON.stringify(linkItems),
        seniorMats.length
      );
    } else {
      db.prepare(
        `UPDATE course_archive_strategies
         SET links_json = ?,
             scanned_file_count = ?,
             instructor_notes_json = CASE WHEN instructor_notes_json = '[]' THEN ? ELSE instructor_notes_json END,
             updated_at = datetime('now')
         WHERE course_id = ?`
      ).run(
        JSON.stringify(linkItems),
        seniorMats.length,
        JSON.stringify(instructorNotes),
        course.id
      );
    }

    totalAdded += added;
    totalSkipped += skippedDuplicates;
    courseReports.push({
      courseCode: course.code,
      courseId: course.id,
      folderName: entry.name,
      added,
      skippedDuplicates,
      totalSeniorFiles: seniorMats.length,
      instructors: instructorNotes.map((i) => i.instructor),
      categories: catCounts,
    });
  }

  const totalSeniorRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM materials m
       JOIN courses c ON c.id = m.course_id
       WHERE c.term_id = ? AND m.source_scope = 'senior_archive'`
    )
    .get(activeTerm.id) as { cnt: number };

  return {
    scannedAt: new Date().toISOString(),
    coursesScanned: courseReports.length,
    totalAdded,
    totalSkippedDuplicates: totalSkipped,
    totalSeniorArchiveFiles: totalSeniorRow?.cnt || 0,
    courses: courseReports,
  };
}
