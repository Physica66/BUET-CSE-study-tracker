import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { UPLOADS_DIR } from "./db";

const RENDER_SRC = path.join(process.cwd(), "scripts", "render_pdf_page.swift");
const RENDER_BIN = path.join(process.cwd(), "scripts", "render_pdf_page");
const SPLIT_SRC = path.join(process.cwd(), "scripts", "split_pdf_range.swift");
const SPLIT_BIN = path.join(process.cwd(), "scripts", "split_pdf_range");

const FIGURES_DIR = path.join(UPLOADS_DIR, "question_figures");
const CHUNKS_DIR = path.join(UPLOADS_DIR, "_pdf_chunks");

let renderChecked = false;
let renderAvailable = false;
let splitChecked = false;
let splitAvailable = false;

function ensureBinary(src: string, bin: string, label: string): boolean {
  if (fs.existsSync(bin)) return true;
  if (!fs.existsSync(src)) return false;
  try {
    execFileSync("swiftc", ["-O", src, "-o", bin], {
      timeout: 30000,
      stdio: "pipe",
    });
    return fs.existsSync(bin);
  } catch (err) {
    console.warn(`[PdfTools] Could not compile ${label}:`, err);
    return false;
  }
}

function ensureRendererBinary(): boolean {
  if (!renderChecked) {
    renderChecked = true;
    renderAvailable = ensureBinary(RENDER_SRC, RENDER_BIN, "render_pdf_page");
  }
  return renderAvailable;
}

function ensureSplitterBinary(): boolean {
  if (!splitChecked) {
    splitChecked = true;
    splitAvailable = ensureBinary(SPLIT_SRC, SPLIT_BIN, "split_pdf_range");
  }
  return splitAvailable;
}

export interface PdfPageChunk {
  chunkIndex: number;
  totalChunks: number;
  startPage: number;
  endPage: number;
  totalPages: number;
}

/**
 * Returns the exact page count of a local PDF via native macOS PDFKit (~25ms).
 */
export function getPdfPageCount(pdfDiskPath: string): number | null {
  if (!pdfDiskPath || !fs.existsSync(pdfDiskPath)) return null;
  if (!ensureSplitterBinary()) return null;
  try {
    const out = execFileSync(SPLIT_BIN, ["info", pdfDiskPath], {
      timeout: 10000,
      stdio: "pipe",
      encoding: "utf8",
    }).trim();
    const count = Number(out);
    return Number.isInteger(count) && count > 0 ? count : null;
  } catch {
    return null;
  }
}

/**
 * Splits a large/merged PDF into sequential page-range chunks so Gemini never drops questions
 * on dense multi-year merged question banks (e.g., 8-year merged PDFs).
 */
export function buildPdfPageChunks(
  totalPages: number | null,
  fileSizeBytes = 0,
  chunkSize = 5
): PdfPageChunk[] {
  if (!totalPages || totalPages <= 1) {
    return [{ chunkIndex: 1, totalChunks: 1, startPage: 1, endPage: totalPages || 1, totalPages: totalPages || 1 }];
  }
  // Small PDFs (<= 6 pages and <= 6 MB) stay single-chunk; larger/merged PDFs split cleanly
  const shouldChunk = totalPages > 6 || (totalPages > 4 && fileSizeBytes > 6 * 1024 * 1024);
  if (!shouldChunk) {
    return [{ chunkIndex: 1, totalChunks: 1, startPage: 1, endPage: totalPages, totalPages }];
  }

  const effectiveSize = fileSizeBytes > 12 * 1024 * 1024 ? Math.min(chunkSize, 4) : chunkSize;
  const ranges: Array<{ startPage: number; endPage: number }> = [];
  for (let start = 1; start <= totalPages; start += effectiveSize) {
    ranges.push({
      startPage: start,
      endPage: Math.min(totalPages, start + effectiveSize - 1),
    });
  }
  return ranges.map((r, i) => ({
    chunkIndex: i + 1,
    totalChunks: ranges.length,
    startPage: r.startPage,
    endPage: r.endPage,
    totalPages,
  }));
}

/**
 * Creates a temporary sliced PDF containing ONLY 1-based pages [startPage..endPage].
 * Always call `cleanup()` in a `finally` block.
 */
export function slicePdfPageRange(
  pdfDiskPath: string,
  startPage: number,
  endPage: number
): { tempPath: string; fileSize: number; cleanup: () => void } | null {
  if (!pdfDiskPath || !fs.existsSync(pdfDiskPath)) return null;
  if (!ensureSplitterBinary()) return null;

  fs.mkdirSync(CHUNKS_DIR, { recursive: true });
  const tempPath = path.join(
    CHUNKS_DIR,
    `chunk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}_p${startPage}_${endPage}.pdf`
  );

  try {
    execFileSync(SPLIT_BIN, ["slice", pdfDiskPath, String(startPage), String(endPage), tempPath], {
      timeout: 20000,
      stdio: "pipe",
    });
    if (fs.existsSync(tempPath) && fs.statSync(tempPath).size > 200) {
      return {
        tempPath,
        fileSize: fs.statSync(tempPath).size,
        cleanup: () => {
          try {
            if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
          } catch {
            // Ignore cleanup failure
          }
        },
      };
    }
  } catch (err) {
    console.warn(
      `[PdfTools] Failed slicing pages ${startPage}-${endPage} of ${path.basename(pdfDiskPath)}:`,
      err instanceof Error ? err.message : err
    );
  }
  return null;
}

/**
 * Renders a 1-based PDF page (optionally cropped to a 0..1000 normalized bounding box)
 * to a local PNG under data/uploads/question_figures/ and returns its local API URL.
 */
export function renderPdfFigureToUpload(params: {
  pdfDiskPath: string;
  materialId: number;
  pageNumber: number;
  figureTag: string;
  bbox?: [number, number, number, number] | null;
}): string | null {
  const { pdfDiskPath, materialId, pageNumber, figureTag, bbox } = params;
  if (!pdfDiskPath || !fs.existsSync(pdfDiskPath)) return null;
  if (!Number.isInteger(pageNumber) || pageNumber < 1) return null;
  if (!ensureRendererBinary()) return null;

  fs.mkdirSync(FIGURES_DIR, { recursive: true });
  const safeTag = figureTag.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 32) || "fig";
  const fileName = `mat_${materialId}_p${pageNumber}_${safeTag}.png`;
  const outDiskPath = path.join(FIGURES_DIR, fileName);

  if (fs.existsSync(outDiskPath) && fs.statSync(outDiskPath).size > 500) {
    return `/api/uploads/question_figures/${fileName}`;
  }

  const cliArgs = [pdfDiskPath, String(pageNumber), outDiskPath];
  if (
    Array.isArray(bbox) &&
    bbox.length === 4 &&
    bbox.every((n) => typeof n === "number" && Number.isFinite(n)) &&
    bbox[2] > bbox[0] + 25 &&
    bbox[3] > bbox[1] + 25
  ) {
    cliArgs.push(
      String(Math.round(bbox[0])),
      String(Math.round(bbox[1])),
      String(Math.round(bbox[2])),
      String(Math.round(bbox[3]))
    );
  }

  try {
    execFileSync(RENDER_BIN, cliArgs, {
      timeout: 15000,
      stdio: "pipe",
    });
    if (fs.existsSync(outDiskPath) && fs.statSync(outDiskPath).size > 500) {
      return `/api/uploads/question_figures/${fileName}`;
    }
  } catch (err) {
    console.warn(
      `[PdfFigureRenderer] Failed rendering page ${pageNumber} of ${path.basename(pdfDiskPath)}:`,
      err instanceof Error ? err.message : err
    );
  }
  return null;
}
