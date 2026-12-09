/**
 * Shared Gemini API error parser & user-friendly formatter.
 * Safe to import in both Next.js API routes (server) and React components (client).
 */

export interface ParsedGeminiError {
  httpStatus: number;
  code: string;
  isTransient: boolean;
  isHighDemand: boolean;
  isRateLimit: boolean;
  rawMessage: string;
  userMessage: string;
}

interface RawErrorPayload {
  status?: number | string;
  code?: number | string;
  message?: string;
  error?: {
    code?: number | string;
    status?: string;
    message?: string;
  };
}

function tryExtractNestedJson(text: string): RawErrorPayload | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  // Direct JSON string
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      return JSON.parse(trimmed) as RawErrorPayload;
    } catch {
      // Fall through to substring search
    }
  }

  // Embedded JSON payload inside SDK error string, e.g. "ApiError: {"error":{"code":503,...}}"
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1)) as RawErrorPayload;
    } catch {
      return null;
    }
  }

  return null;
}

export function parseGeminiErrorInfo(err: unknown): ParsedGeminiError {
  let numericStatus = 0;
  let statusCodeStr = "";
  let rawMessage = "";

  if (typeof err === "string") {
    rawMessage = err;
  } else if (err && typeof err === "object") {
    const obj = err as RawErrorPayload & { cause?: unknown };
    if (typeof obj.status === "number") numericStatus = obj.status;
    else if (typeof obj.code === "number") numericStatus = obj.code;
    if (typeof obj.status === "string") statusCodeStr = obj.status;
    if (typeof obj.code === "string") statusCodeStr = obj.code;
    if (typeof obj.message === "string") rawMessage = obj.message;
    if (obj.error) {
      if (typeof obj.error.code === "number") numericStatus = obj.error.code;
      if (typeof obj.error.status === "string") statusCodeStr = obj.error.status;
      if (typeof obj.error.message === "string") rawMessage = obj.error.message;
    }
  }

  // Unwrap nested JSON error blobs returned by @google/genai
  const nested = tryExtractNestedJson(rawMessage);
  if (nested) {
    const inner = nested.error ?? nested;
    if (typeof inner.code === "number") numericStatus = inner.code;
    if (typeof inner.status === "string") statusCodeStr = inner.status;
    if (typeof inner.message === "string" && inner.message.trim()) {
      rawMessage = inner.message.trim();
    }
  }

  const combined = `${numericStatus} ${statusCodeStr} ${rawMessage}`.toLowerCase();

  const isHighDemand =
    numericStatus === 503 ||
    statusCodeStr.toUpperCase() === "UNAVAILABLE" ||
    /503|unavailable|high demand|overloaded|service is currently unavailable|temporarily unavailable/.test(
      combined
    );

  const isRateLimit =
    numericStatus === 429 ||
    statusCodeStr.toUpperCase() === "RESOURCE_EXHAUSTED" ||
    /429|resource_exhausted|rate limit|too many requests|quota exceeded/.test(combined);

  const isTransient = isHighDemand || isRateLimit;

  const isAuthError =
    numericStatus === 401 ||
    numericStatus === 403 ||
    /api_key_invalid|api key not valid|invalid api key|permission_denied|unauthenticated/.test(
      combined
    );

  const isNotFound =
    numericStatus === 404 ||
    statusCodeStr.toUpperCase() === "NOT_FOUND" ||
    /is not found for api version|model.*not found/.test(combined);

  let httpStatus = numericStatus || 500;
  let code = statusCodeStr || "AI_ERROR";
  let userMessage = rawMessage || "AI request failed. Please try again.";

  if (isHighDemand) {
    httpStatus = 503;
    code = "UNAVAILABLE";
    userMessage =
      "Model is experiencing high demand right now; please retry or switch models in Settings.";
  } else if (isRateLimit) {
    httpStatus = 429;
    code = "RESOURCE_EXHAUSTED";
    userMessage =
      "Model is temporarily rate-limited (high demand); please wait a moment and retry or switch models in Settings.";
  } else if (isAuthError) {
    httpStatus = numericStatus === 403 ? 403 : 401;
    code = "AUTH_ERROR";
    userMessage = "Your Gemini API key was rejected. Please check or update it in Settings.";
  } else if (isNotFound) {
    httpStatus = 404;
    code = "MODEL_NOT_FOUND";
    userMessage =
      "The selected Gemini model is unavailable for your key. Please switch models in Settings.";
  } else if (rawMessage.startsWith("{") || rawMessage.includes('"error":')) {
    userMessage = "Gemini returned an unexpected error; please retry or switch models in Settings.";
  }

  return {
    httpStatus,
    code,
    isTransient,
    isHighDemand,
    isRateLimit,
    rawMessage,
    userMessage,
  };
}

/**
 * Frontend helper: cleans any fetch/API error string or Error object into a clear UI message,
 * preventing raw JSON error strings from ever reaching the screen.
 */
export function formatClientApiError(
  errOrPayload: unknown,
  fallback = "Request failed. Please try again."
): string {
  if (!errOrPayload) return fallback;
  const parsed = parseGeminiErrorInfo(errOrPayload);
  if (parsed.isHighDemand || parsed.isRateLimit || parsed.code === "AUTH_ERROR" || parsed.code === "MODEL_NOT_FOUND") {
    return parsed.userMessage;
  }
  const msg = parsed.userMessage.trim();
  if (!msg || msg.startsWith("{") || msg.includes('{"error"')) {
    return fallback;
  }
  return msg;
}
