import { NextRequest, NextResponse } from "next/server";
import { getSetting, loadDemoSampleData, setSetting } from "@/lib/db";
import {
  CURATED_GEMINI_MODELS,
  DEFAULT_GEMINI_MODEL,
  getGeminiConfig,
  isLiteGeminiModel,
  listAccountGeminiModels,
} from "@/lib/gemini";

export const dynamic = "force-dynamic";

export async function GET() {
  const { apiKey, model, fallbackModel } = getGeminiConfig();
  return NextResponse.json({
    configured: Boolean(apiKey),
    maskedKey: apiKey ? `${apiKey.slice(0, 6)}••••${apiKey.slice(-4)}` : null,
    model,
    fallbackModel,
    primaryIsLite: isLiteGeminiModel(model),
    fallbackIsLite: isLiteGeminiModel(fallbackModel),
    availableModels: CURATED_GEMINI_MODELS,
    includeSeniorArchiveInAi: getSetting("include_senior_archive_in_ai") === "1",
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    if (body.action === "load_demo") {
      const result = loadDemoSampleData();
      return NextResponse.json({ ok: true, ...result });
    }

    if (body.action === "sync_models") {
      const discovered = await listAccountGeminiModels();
      return NextResponse.json({ ok: true, discovered });
    }

    if ("apiKey" in body) {
      setSetting("gemini_api_key", String(body.apiKey || "").trim());
    }
    if ("model" in body) {
      setSetting("gemini_model", String(body.model || DEFAULT_GEMINI_MODEL).trim());
    }
    if ("fallbackModel" in body) {
      setSetting("gemini_fallback_model", String(body.fallbackModel || "auto").trim());
    }
    if ("includeSeniorArchiveInAi" in body) {
      setSetting("include_senior_archive_in_ai", body.includeSeniorArchiveInAi ? "1" : "0");
    }

    const { apiKey, model, fallbackModel } = getGeminiConfig();
    return NextResponse.json({
      ok: true,
      configured: Boolean(apiKey),
      maskedKey: apiKey ? `${apiKey.slice(0, 6)}••••${apiKey.slice(-4)}` : null,
      model,
      fallbackModel,
      primaryIsLite: isLiteGeminiModel(model),
      fallbackIsLite: isLiteGeminiModel(fallbackModel),
      includeSeniorArchiveInAi: getSetting("include_senior_archive_in_ai") === "1",
    });
  } catch (err) {
    console.error("POST /api/settings error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update settings" },
      { status: 500 }
    );
  }
}
