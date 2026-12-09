# BUET CSE Study Tracker — Level 1 Term 2 Knowledge Hub

A local-first **Next.js + TypeScript + SQLite** study workspace tailored to the official **BUET CSE Undergraduate Course Information Booklet (Nov 2023)**.

## Features Built

- **Official Level 1 Term 2 Pre-Seeded (9 Courses, 20.25 Credits)**:
  - **Theory**: `CSE 105` (DSA I, legacy `CSE 203`), `CSE 107` (OOP — C++ & Java), `MATH 143` (Linear Algebra, legacy overlap `MATH 247`), `CHEM 113` (Chemistry), `ME 165` (Basic Mechanical Engineering)
  - **Sessionals**: `CSE 106` (DSA I Sessional), `CSE 108` (OOP Sessional + Project), `CHEM 118` (Chemistry Sessional), `ME 174` (ME Drawing & CAD)
  - **Term Switcher**: Add `Level 2 Term 1 (2-1)` or `Level 2 Term 2 (2-2)` directly from the official booklet catalog anytime.
- **Course & Syllabus Mastery Hub**:
  - Atomic syllabus topics grouped by module with the 4-stage pipeline: **Slide Reviewed → Handwritten Note Added → Question Bank Solved → Revision Ready**.
  - 1–5 confidence meter, inline quick revision notes, and automatic exam-priority flags.
- **Lecture & Handwritten Note Vault + Side-by-Side Viewer**:
  - Upload PDFs and scanned/tablet handwritten notes tagged by type, syllabus topic, lecture number, and version (`v1`, `revised-midterm`).
  - Pin any two files into the **Side-by-Side Split Viewer** (e.g., Teacher Slide PDF on the left ↔ Handwritten Note on the right).
- **Term Final Question Bank & Topic Analytics**:
  - Index past Term Final questions by year, section, question part (`Q2(a)`), marks, difficulty, and legacy course code (`CSE 203 → CSE 105`).
  - Stacked marks bar chart (Solved vs. Gap marks per topic), Topic Exam-Priority Heatmap, and Term-over-Term repetition trend table.
- **Sessional & Lab Companion**:
  - Track `CSE 106` offlines, `CSE 108` OOP project milestones, `CHEM 118` reports, and `ME 174` plates with due-date countdowns.
- **Built-In Gemini AI Copilot (BYO API Key)**:
  - **Auto-Ingest & Topic Tagging**: Analyze uploaded slides/notes or extract all questions from a past Term Final PDF into structured JSON for one-click import.
  - **Handwritten Note & Derivation Checker**: Cross-check handwritten notes against a reference lecture slide to spot sign errors, missing steps, and edge cases.
  - **Past-Paper Pattern & Gap Analyzer**: Generates a ranked study order based on historical marks and your solve gaps.
  - **Course-Scoped Study Tutor**: Chat grounded in your syllabus, topic notes, unsolved questions, and up to 3 attached slides/notes.

## Running Locally

```bash
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000).

All data is stored locally in `data/study-tracker.db` and `data/uploads/`. Add your Gemini API key from **AI & Settings** in the bottom-left sidebar (or set `GEMINI_API_KEY` in `.env.local`). Defaults to **Gemini 4 Hydrogen** (`gemini-4-hydrogen`) with a 1-click toggle to **Gemini 4 Neon** (`gemini-4-neon`).
