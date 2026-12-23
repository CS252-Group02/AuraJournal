import type { MemoirChapter, RecapData } from "./types";

export interface ExportMemoirHtmlOptions {
  bookTitle: string;
  recapData: RecapData;
  chapters: MemoirChapter[];
  imageFetcher?: (path: string, signal?: AbortSignal) => Promise<Blob>;
  signal?: AbortSignal;
}

export function escapeHtml(value: string) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

type DocumentOptions = Pick<ExportMemoirHtmlOptions, "bookTitle" | "recapData" | "chapters"> &
  { imageDataUrls: Record<string, string> };

export function buildMemoirHtmlDocument(
  {bookTitle, recapData, chapters, imageDataUrls}: DocumentOptions,
  reader: {js: string; css: string}
) {
  const photos: string[] = [];
  const photoIds = new Map<string, string>();
  for (const [key, url] of Object.entries(imageDataUrls)) {
    if (!/^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(url)) continue;
    photoIds.set(key, String(photos.length));
    photos.push(url);
  }
  // Keep private endpoints out of the file. User data is text, never executable JS.
  const data = JSON.stringify({bookTitle, recapData, chapters, photos}, (key, value) =>
    key === "imageUrl" ? photoIds.get(value) ?? null : value);
  const nonce = crypto.randomUUID().replaceAll("-", "");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${escapeHtml(bookTitle)}</title><style>
*{box-sizing:border-box}body,h1,h2,h3,p{margin:0}body,button{font-family:Georgia,serif}
${reader.css}</style></head><body><div id="root"></div>
<div hidden id="memoir-data">${escapeHtml(data)}</div>
<script nonce="${nonce}">${reader.js.replace(/<\/script/gi, "<\\/script")}</script></body></html>`;
}

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function exportMemoirHtml(options: ExportMemoirHtmlOptions) {
  const { chapters, signal, bookTitle, recapData } = options;
  const fetchImage = options.imageFetcher ?? (async (path: string, signal?: AbortSignal) => {
    const { apiPng } = await import("../../lib/api.js");
    return apiPng(path, {signal});
  });
  const paths = new Set<string>();
  for (const chapter of chapters) for (const arc of chapter.arcs) {
    for (const path of [arc.imageUrl, ...arc.sideStories.map(s => s.imageUrl)]) {
      if (path && /^\/api\/entries\/[\w-]+\/pixel-art\/content$/.test(path)) paths.add(path);
    }
  }
  const imageDataUrls: Record<string, string> = {};
  const queue = paths.values();
  async function worker() {
    for (const path of queue) {
      signal?.throwIfAborted();
      try {
        const blob = await fetchImage(path, signal);
        if (blob.type === "image/png") imageDataUrls[path] = await toDataUrl(blob);
      } catch { signal?.throwIfAborted(); }
    }
  }
  await Promise.all(Array.from({length: Math.min(4, paths.size)}, worker));
  signal?.throwIfAborted();
  const {reader} = await import("virtual:memoir-reader");
  signal?.throwIfAborted();
  const html = buildMemoirHtmlDocument({...options, imageDataUrls}, reader);
  const slug = bookTitle.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").slice(0, 80).replace(/^-|-$/g, "") || "storybook";
  const filename = `aurajournal-${recapData.year}-${slug}.html`;
  const link = document.createElement("a");
  link.download = filename;
  link.href = URL.createObjectURL(new Blob([html], {type: "text/html;charset=utf-8"}));
  try {
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return {filename, imageCount: Object.keys(imageDataUrls).length};
}
