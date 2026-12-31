import { pageKey } from "@app/shared";
import type { Chapter } from "./extract.ts";

/** OUT-04: links between pages in the same file go to the matching chapter. They become "#c2" or "#c2-14". */
export function linkChapters(chapters: Chapter[]): void {
  const byKey = new Map<string, Chapter>();
  for (const chapter of chapters) for (const key of chapter.keys) if (!byKey.has(key)) byKey.set(key, chapter);
  for (const chapter of chapters) {
    for (const link of chapter.body.querySelectorAll("a[href^=http]")) {
      const url = new URL(link.getAttribute("href")!);
      const target = byKey.get(pageKey(url.href));
      if (!target) continue;
      const id = url.hash.length > 1 ? target.anchor(url.hash.slice(1)) : null;
      link.setAttribute("href", `#${id ?? target.id}`);
    }
  }
}
