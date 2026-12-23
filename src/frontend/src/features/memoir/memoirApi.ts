import { api } from "../../lib/api.js";
import type { ChapterTitlesResponse, MemoirResponse } from "./types";

type ApiOptions = { method?: string; body?: unknown; signal?: AbortSignal };
const request = api as unknown as (path: string, options?: ApiOptions) => Promise<unknown>;

export function loadMemoir(year: number, signal?: AbortSignal): Promise<MemoirResponse> {
  const tzOffset = -new Date().getTimezoneOffset();
  const path = `/api/memoir/${encodeURIComponent(year)}?tz_offset_minutes=${tzOffset}`;
  return request(path, { signal }) as Promise<MemoirResponse>;
}

export async function persistMemoirTitle(year: number, title: string): Promise<void> {
  await request(`/api/memoir/${encodeURIComponent(year)}/title`, {
    method: "POST",
    body: { title },
  });
}

export async function deleteMemoirTitle(year: number): Promise<void> {
  await request(`/api/memoir/${encodeURIComponent(year)}/title`, { method: "DELETE" });
}

export function generateMemoirChapterTitles(
  year: number,
  { forceRefresh = false, signal }: { forceRefresh?: boolean; signal?: AbortSignal } = {}
): Promise<ChapterTitlesResponse> {
  return request(`/api/memoir/${encodeURIComponent(year)}/chapter-titles`, {
    method: "POST",
    body: { force_refresh: Boolean(forceRefresh) },
    signal,
  }) as Promise<ChapterTitlesResponse>;
}
