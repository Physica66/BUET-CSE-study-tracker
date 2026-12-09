import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { getSetting } from "./db";
import type { PlaylistPreviewItem, PlaylistPreviewResult } from "./types";

const execFileAsync = promisify(execFile);

export interface ParsedYouTubeUrl {
  videoId: string | null;
  playlistId: string | null;
  isPlaylist: boolean;
  canonicalUrl: string;
}

export function parseYouTubeUrl(rawUrl: string): ParsedYouTubeUrl {
  const trimmed = rawUrl.trim();
  let videoId: string | null = null;
  let playlistId: string | null = null;

  try {
    const parsed = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();

    playlistId = parsed.searchParams.get("list");

    if (host === "youtu.be") {
      const seg = parsed.pathname.split("/").filter(Boolean)[0];
      if (seg) videoId = seg;
    } else if (host.endsWith("youtube.com") || host.endsWith("youtube-nocookie.com")) {
      if (parsed.pathname === "/watch") {
        videoId = parsed.searchParams.get("v");
      } else if (parsed.pathname.startsWith("/shorts/")) {
        videoId = parsed.pathname.split("/")[2] || null;
      } else if (parsed.pathname.startsWith("/embed/")) {
        videoId = parsed.pathname.split("/")[2] || null;
      } else if (parsed.pathname.startsWith("/live/")) {
        videoId = parsed.pathname.split("/")[2] || null;
      }
    }
  } catch {
    // Fallback regex parsing
    const vMatch = trimmed.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([A-Za-z0-9_-]{11})/);
    if (vMatch) videoId = vMatch[1];
    const lMatch = trimmed.match(/[?&]list=([A-Za-z0-9_-]+)/);
    if (lMatch) playlistId = lMatch[1];
  }

  // Ignore YouTube auto-mix Radio lists starting with RD unless explicitly /playlist
  const isRealPlaylist = Boolean(
    playlistId && (!playlistId.startsWith("RD") || trimmed.includes("/playlist"))
  );

  const canonicalUrl = videoId
    ? `https://www.youtube.com/watch?v=${videoId}${isRealPlaylist && playlistId ? `&list=${playlistId}` : ""}`
    : isRealPlaylist && playlistId
    ? `https://www.youtube.com/playlist?list=${playlistId}`
    : trimmed;

  return {
    videoId,
    playlistId: isRealPlaylist ? playlistId : null,
    isPlaylist: isRealPlaylist,
    canonicalUrl,
  };
}

export async function fetchSingleVideoMeta(
  url: string
): Promise<{ title: string | null; channelName: string | null }> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return { title: null, channelName: null };
    const data = (await res.json()) as { title?: string; author_name?: string };
    return {
      title: data.title || null,
      channelName: data.author_name || null,
    };
  } catch {
    return { title: null, channelName: null };
  }
}

async function fetchViaYouTubeDataApi(
  playlistId: string,
  apiKey: string
): Promise<{ playlistTitle: string; items: PlaylistPreviewItem[] }> {
  // Fetch playlist title
  let playlistTitle = `YouTube Playlist (${playlistId})`;
  try {
    const plRes = await fetch(
      `https://www.googleapis.com/youtube/v3/playlists?part=snippet&id=${encodeURIComponent(
        playlistId
      )}&key=${encodeURIComponent(apiKey)}`
    );
    if (plRes.ok) {
      const plData = (await plRes.json()) as {
        items?: Array<{ snippet?: { title?: string } }>;
      };
      if (plData.items?.[0]?.snippet?.title) {
        playlistTitle = plData.items[0].snippet.title;
      }
    }
  } catch {
    // Keep default title
  }

  const items: PlaylistPreviewItem[] = [];
  let pageToken = "";
  let pageCount = 0;

  while (pageCount < 4) {
    pageCount++;
    const params = new URLSearchParams({
      part: "snippet,contentDetails",
      playlistId,
      maxResults: "50",
      key: apiKey,
    });
    if (pageToken) params.set("pageToken", pageToken);

    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/playlistItems?${params.toString()}`
    );
    if (!res.ok) {
      throw new Error(`YouTube Data API error (${res.status})`);
    }

    const data = (await res.json()) as {
      nextPageToken?: string;
      items?: Array<{
        snippet?: {
          title?: string;
          position?: number;
          videoOwnerChannelTitle?: string;
          channelTitle?: string;
          resourceId?: { videoId?: string };
        };
        contentDetails?: { videoId?: string };
      }>;
    };

    for (const entry of data.items || []) {
      const videoId = entry.contentDetails?.videoId || entry.snippet?.resourceId?.videoId;
      const title = entry.snippet?.title || "";
      if (!videoId || title === "Deleted video" || title === "Private video") continue;
      const pos =
        typeof entry.snippet?.position === "number"
          ? entry.snippet.position + 1
          : items.length + 1;
      items.push({
        title,
        video_id: videoId,
        youtube_url: `https://www.youtube.com/watch?v=${videoId}&list=${playlistId}`,
        channel_name:
          entry.snippet?.videoOwnerChannelTitle || entry.snippet?.channelTitle || null,
        position_index: pos,
      });
    }

    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }

  return { playlistTitle, items };
}

async function fetchViaYtDlp(
  playlistUrl: string,
  playlistId: string
): Promise<{ playlistTitle: string; items: PlaylistPreviewItem[] } | null> {
  const candidates = ["/opt/homebrew/bin/yt-dlp", "/usr/local/bin/yt-dlp", "yt-dlp"];
  for (const bin of candidates) {
    try {
      const { stdout } = await execFileAsync(
        bin,
        ["--flat-playlist", "--dump-single-json", "--no-warnings", playlistUrl],
        { timeout: 20000, maxBuffer: 15 * 1024 * 1024 }
      );
      const parsed = JSON.parse(stdout) as {
        title?: string;
        uploader?: string;
        channel?: string;
        entries?: Array<{
          id?: string;
          title?: string;
          url?: string;
          channel?: string;
          uploader?: string;
          duration_string?: string;
        }>;
      };

      const playlistTitle = parsed.title || `YouTube Playlist (${playlistId})`;
      const items: PlaylistPreviewItem[] = [];
      (parsed.entries || []).forEach((e, idx) => {
        if (!e?.id || !e.title || e.title === "[Private video]" || e.title === "[Deleted video]") {
          return;
        }
        items.push({
          title: e.title,
          video_id: e.id,
          youtube_url: `https://www.youtube.com/watch?v=${e.id}&list=${playlistId}`,
          channel_name: e.channel || e.uploader || parsed.channel || parsed.uploader || null,
          position_index: idx + 1,
          duration_text: e.duration_string || null,
        });
      });

      if (items.length > 0) {
        return { playlistTitle, items };
      }
    } catch {
      // Try next binary candidate
    }
  }
  return null;
}

function extractTextRuns(obj: unknown): string | null {
  if (!obj || typeof obj !== "object") return null;
  const o = obj as { simpleText?: string; runs?: Array<{ text?: string }> };
  if (typeof o.simpleText === "string") return o.simpleText;
  if (Array.isArray(o.runs)) {
    return o.runs.map((r) => r.text || "").join("").trim() || null;
  }
  return null;
}

function collectPlaylistRenderers(
  node: unknown,
  outLegacy: Array<Record<string, unknown>>,
  outLockup: Array<Record<string, unknown>>
): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) collectPlaylistRenderers(item, outLegacy, outLockup);
    return;
  }
  const rec = node as Record<string, unknown>;
  if (rec.playlistVideoRenderer && typeof rec.playlistVideoRenderer === "object") {
    outLegacy.push(rec.playlistVideoRenderer as Record<string, unknown>);
  }
  if (rec.lockupViewModel && typeof rec.lockupViewModel === "object") {
    outLockup.push(rec.lockupViewModel as Record<string, unknown>);
  }
  for (const val of Object.values(rec)) {
    if (val && typeof val === "object") {
      collectPlaylistRenderers(val, outLegacy, outLockup);
    }
  }
}

function extractDurationFromLockup(lockup: Record<string, unknown>): string | null {
  const ci = lockup.contentImage as
    | {
        thumbnailViewModel?: {
          overlays?: Array<{
            thumbnailBottomOverlayViewModel?: {
              badges?: Array<{ thumbnailBadgeViewModel?: { text?: string } }>;
            };
            thumbnailOverlayBadgeViewModel?: {
              thumbnailBadges?: Array<{ thumbnailBadgeViewModel?: { text?: string } }>;
            };
          }>;
        };
      }
    | undefined;
  const overlays = ci?.thumbnailViewModel?.overlays || [];
  for (const ov of overlays) {
    const t1 = ov.thumbnailBottomOverlayViewModel?.badges?.[0]?.thumbnailBadgeViewModel?.text;
    if (t1) return t1;
    const t2 = ov.thumbnailOverlayBadgeViewModel?.thumbnailBadges?.[0]?.thumbnailBadgeViewModel?.text;
    if (t2) return t2;
  }
  return null;
}

function extractChannelFromLockup(lockup: Record<string, unknown>): string | null {
  const md = lockup.metadata as
    | {
        lockupMetadataViewModel?: {
          image?: { decoratedAvatarViewModel?: { a11yLabel?: string } };
          metadata?: {
            contentMetadataViewModel?: {
              metadataRows?: Array<{
                metadataParts?: Array<{ text?: { content?: string } }>;
              }>;
            };
          };
        };
      }
    | undefined;

  const a11y = md?.lockupMetadataViewModel?.image?.decoratedAvatarViewModel?.a11yLabel;
  if (a11y) {
    const cleaned = a11y.replace(/^Go to channel\s+/i, "").trim();
    if (cleaned) return cleaned;
  }

  const rowPart =
    md?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows?.[0]
      ?.metadataParts?.[0]?.text?.content;
  if (rowPart && !/^\d[\d.,]*[KMB]?(\s*views)?$/i.test(rowPart.trim())) {
    return rowPart.trim();
  }

  return null;
}

async function fetchViaPublicPlaylistHtml(
  playlistId: string
): Promise<{ playlistTitle: string; items: PlaylistPreviewItem[] }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  const res = await fetch(
    `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}&hl=en`,
    {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: controller.signal,
    }
  );
  clearTimeout(timer);

  if (!res.ok) {
    throw new Error(`Could not load playlist page (HTTP ${res.status})`);
  }

  const html = await res.text();
  const match =
    html.match(/var\s+ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/) ||
    html.match(/window\["ytInitialData"\]\s*=\s*(\{[\s\S]*?\});/);

  if (!match?.[1]) {
    throw new Error("Could not parse YouTube playlist metadata from page");
  }

  const initialData = JSON.parse(match[1]) as {
    metadata?: { playlistMetadataRenderer?: { title?: string } };
    header?: { playlistHeaderRenderer?: { title?: unknown } };
  };

  const playlistTitle =
    initialData.metadata?.playlistMetadataRenderer?.title ||
    extractTextRuns(initialData.header?.playlistHeaderRenderer?.title) ||
    `YouTube Playlist (${playlistId})`;

  const legacyRenderers: Array<Record<string, unknown>> = [];
  const lockupRenderers: Array<Record<string, unknown>> = [];
  collectPlaylistRenderers(initialData, legacyRenderers, lockupRenderers);

  const seen = new Set<string>();
  const items: PlaylistPreviewItem[] = [];

  for (const r of legacyRenderers) {
    const videoId = typeof r.videoId === "string" ? r.videoId : null;
    const title = extractTextRuns(r.title);
    if (!videoId || !title || seen.has(videoId)) continue;
    if (title === "[Private video]" || title === "[Deleted video]") continue;
    seen.add(videoId);

    const channelName = extractTextRuns(r.shortBylineText);
    const durationText = extractTextRuns(r.lengthText);
    const idxText = extractTextRuns(r.index);
    const parsedIndex = idxText ? Number(idxText) : NaN;

    items.push({
      title,
      video_id: videoId,
      youtube_url: `https://www.youtube.com/watch?v=${videoId}&list=${playlistId}`,
      channel_name: channelName,
      position_index: Number.isFinite(parsedIndex) && parsedIndex > 0 ? parsedIndex : items.length + 1,
      duration_text: durationText,
    });
  }

  for (const lv of lockupRenderers) {
    const videoId = typeof lv.contentId === "string" ? lv.contentId : null;
    const md = lv.metadata as
      | { lockupMetadataViewModel?: { title?: { content?: string } } }
      | undefined;
    const title = md?.lockupMetadataViewModel?.title?.content?.trim() || null;
    if (!videoId || videoId.length !== 11 || !title || seen.has(videoId)) continue;
    if (title === "[Private video]" || title === "[Deleted video]") continue;
    seen.add(videoId);

    items.push({
      title,
      video_id: videoId,
      youtube_url: `https://www.youtube.com/watch?v=${videoId}&list=${playlistId}`,
      channel_name: extractChannelFromLockup(lv),
      position_index: items.length + 1,
      duration_text: extractDurationFromLockup(lv),
    });
  }

  return { playlistTitle, items };
}

export async function previewYouTubePlaylist(rawUrl: string): Promise<PlaylistPreviewResult> {
  const parsed = parseYouTubeUrl(rawUrl);

  // Single video fallback
  if (!parsed.isPlaylist || !parsed.playlistId) {
    const meta = await fetchSingleVideoMeta(parsed.canonicalUrl);
    return {
      is_playlist: false,
      playlist_id: null,
      playlist_title: null,
      extractor: "single_video",
      items: parsed.videoId
        ? [
            {
              title: meta.title || `YouTube Video (${parsed.videoId})`,
              video_id: parsed.videoId,
              youtube_url: parsed.canonicalUrl,
              channel_name: meta.channelName,
              position_index: 1,
            },
          ]
        : [],
    };
  }

  const playlistId = parsed.playlistId;
  const playlistUrl = `https://www.youtube.com/playlist?list=${playlistId}`;
  const ytApiKey = process.env.YOUTUBE_API_KEY || getSetting("youtube_api_key");

  // 1. Official YouTube Data API v3 if YOUTUBE_API_KEY is set
  if (ytApiKey && ytApiKey.trim()) {
    try {
      const apiRes = await fetchViaYouTubeDataApi(playlistId, ytApiKey.trim());
      if (apiRes.items.length > 0) {
        return {
          is_playlist: true,
          playlist_id: playlistId,
          playlist_title: apiRes.playlistTitle,
          extractor: "youtube_api",
          items: apiRes.items,
        };
      }
    } catch {
      // Fall through to yt-dlp / web extractor
    }
  }

  // 2. Local yt-dlp --flat-playlist --dump-single-json if installed
  const ytDlpRes = await fetchViaYtDlp(playlistUrl, playlistId);
  if (ytDlpRes && ytDlpRes.items.length > 0) {
    return {
      is_playlist: true,
      playlist_id: playlistId,
      playlist_title: ytDlpRes.playlistTitle,
      extractor: "yt_dlp",
      items: ytDlpRes.items,
    };
  }

  // 3. Built-in public playlist page extractor (no external tool or API key needed)
  try {
    const htmlRes = await fetchViaPublicPlaylistHtml(playlistId);
    if (htmlRes.items.length > 0) {
      return {
        is_playlist: true,
        playlist_id: playlistId,
        playlist_title: htmlRes.playlistTitle,
        extractor: "web_fallback",
        items: htmlRes.items,
      };
    }
  } catch {
    // Fall through to clean offline/private fallback
  }

  // Clean fallback if offline or playlist is private
  if (parsed.videoId) {
    const meta = await fetchSingleVideoMeta(parsed.canonicalUrl);
    return {
      is_playlist: true,
      playlist_id: playlistId,
      playlist_title: `Playlist (${playlistId})`,
      extractor: "web_fallback",
      items: [
        {
          title: meta.title || `YouTube Video (${parsed.videoId})`,
          video_id: parsed.videoId,
          youtube_url: parsed.canonicalUrl,
          channel_name: meta.channelName,
          position_index: 1,
        },
      ],
      warning:
        "Could not fetch the full playlist (check internet connection or ensure the playlist is public/unlisted). Showing the linked video instead; installing yt-dlp (`brew install yt-dlp`) or setting YOUTUBE_API_KEY improves large playlist imports.",
    };
  }

  return {
    is_playlist: true,
    playlist_id: playlistId,
    playlist_title: null,
    extractor: "web_fallback",
    items: [],
    warning:
      "Could not extract videos from this playlist right now (offline, private playlist, or YouTube rate limit). You can still paste individual video URLs directly, or install yt-dlp (`brew install yt-dlp`) locally.",
  };
}
