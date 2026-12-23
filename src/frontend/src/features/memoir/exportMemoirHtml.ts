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

export function buildMemoirHtmlDocument({bookTitle, recapData: r, chapters, imageDataUrls}: DocumentOptions) {
  const e = escapeHtml;
  const image = (path?: string | null) => {
    const url = path && imageDataUrls[path];
    return url && /^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(url) ? `<img alt="" src="${url}">` : "";
  };
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<title>${e(bookTitle)}</title><style>
body{background:#fbfaf6;color:#1c2541;margin:auto;max-width:46rem;padding:4vw;font:18px/1.65 Georgia,serif;overflow-wrap:anywhere}
header{padding:8%;background:#1c2541;color:#fbfaf6;border-top:5px solid #e4ba6c}
h1{line-height:1.15;font-size:clamp(2rem,6vw,4rem)} h2,a{color:#2b3860}
article,section{margin:3rem 0;border-top:1px solid #e4ba6c} img{max-width:100%;max-height:26rem}p{white-space:pre-wrap}
@media print{header,section{break-after:page}header{background:white;color:#1c2541}h2,h3,h4{break-after:avoid}img{break-inside:avoid}}
</style></head><body><header>${e(String(r.year))} · ${e(String(r.pagesWritten))} pages · ${chapters.length} chapters
<h1>${e(bookTitle)}</h1><p>${e(r.subtitle)}</p><strong>${e(r.persona.archetype)}</strong>
<p>${e(r.persona.comment)} · ${e(r.persona.signatureTrait)}</p></header>
<nav><h2>Contents</h2><ol>${chapters.map((ch,i) =>
    `<li><a href="#ch-${i}">${e(ch.title)}</a></li>`).join("")}</ol></nav>
${chapters.map((ch,i) => `<section id="ch-${i}"><h2>${e(ch.title)}</h2>
<p>${e(ch.dateRange)} · ${ch.tags.map(e).join(" · ")}</p>
${ch.arcs.map(arc => `<article><h3>${e(arc.title)}</h3>${e(arc.dateRange)}<p>${e(arc.caption)}</p>
${arc.sideStories.some(s => s.imageUrl === arc.imageUrl) ? "" : image(arc.imageUrl)}
${arc.sideStories.map(s => `<h4>${e(s.title)}</h4><p>${e(s.date)} · ${e(s.mood)}</p>
${image(s.imageUrl)}${s.fullText.map(p => `<p>${e(p)}</p>`).join("")}`).join("")}</article>`).join("")}
</section>`).join("")}</body></html>`;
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
  const html = buildMemoirHtmlDocument({...options, imageDataUrls});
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
