import { setTimeout as sleep } from "node:timers/promises";
import { pageKey, type ConvertJob, type Finish, type PageError } from "@app/shared";
import type { Browser, BrowserContext } from "playwright";
import { buildEpub } from "./epub.ts";
import { capture } from "./capture.ts";
import { toChapter, type Chapter } from "./extract.ts";
import { ImageStore } from "./images.ts";
import { loadPage } from "./load-page.ts";
import { linkChapters } from "./links.ts";
import { printClean } from "./pdf-clean.ts";
import { joinOriginals, printOriginal, type Original } from "./pdf-original.ts";
import { PageFailure, Stopped, type Reporter } from "./report.ts";
import { readRobots } from "./robots.ts";

/** Everything the file writers need to know about the document as a whole. */
export type Book = {
  title: string;
  lang: string;
  dir: "ltr" | "rtl";
  source: string;
  date: Date;
  chapters: Chapter[];
  images: ImageStore;
};

export async function convert(browser: Browser, context: BrowserContext, job: ConvertJob, reporter: Reporter, proxyUrl: string): Promise<Finish> {
  const { options, formats, pages } = job;
  const wantsOriginal = formats.includes("pdf") && options.layout === "original";
  const wantsClean = formats.includes("epub") || !wantsOriginal;
  const several = pages.length > 1;
  // D-12: the one page a user typed is not checked against robots.txt.
  const allowed = several ? await readRobots(context, pages[0]!.address) : () => true;

  const images = new ImageStore(context, options.images);
  const chapters: Chapter[] = [];
  const originals: Original[] = [];
  const outcomes: { position: number; errorCode: PageError | null }[] = [];

  for (const [index, { address, position }] of pages.entries()) {
    await reporter.step("opening", index);
    if (index > 0) await sleep(1_000 + Math.random() * 1_000); // MUL-06
    try {
      if (!allowed(address)) throw new PageFailure("ROBOTS_DISALLOWED");
      const opened = await loadPage(context, address, proxyUrl, job.pageTimeoutSeconds);
      try {
        if (!(await reporter.opened(position, opened.address))) throw new PageFailure("ADDRESS_NOT_ALLOWED");
        // Reading comes first, because printing changes the page's styles.
        const captured = await capture(opened.page);
        if (wantsClean) {
          const chapter = await toChapter(captured, { address, finalAddress: opened.address, number: chapters.length + 1, images });
          if (chapter) chapters.push(chapter);
          else if (!wantsOriginal) throw new PageFailure("NO_CONTENT");
        }
        if (wantsOriginal) {
          const pagesBefore = originals.reduce((sum, item) => sum + item.pageCount, 0);
          originals.push({ ...(await printOriginal(opened.page, options, pagesBefore)), title: captured.title, keys: [pageKey(address), pageKey(opened.address)] });
        }
      } finally {
        await opened.page.close().catch(() => {});
      }
      outcomes.push({ position, errorCode: null });
    } catch (error) {
      if (error instanceof Stopped || !(error instanceof PageFailure)) throw error;
      outcomes.push({ position, errorCode: error.code });
    }
  }
  await reporter.step("opening", pages.length);

  // MUL-05: only a job in which every page failed is a failed job.
  if (outcomes.every((outcome) => outcome.errorCode)) return { result: "failed", errorCode: outcomes[0]!.errorCode!, pages: outcomes };
  if (formats.includes("epub") && chapters.length === 0) return { result: "failed", errorCode: "NO_CONTENT", pages: outcomes };

  const first = chapters[0];
  const title = options.title || first?.title || originals[0]?.title || new URL(pages[0]!.address).hostname;
  linkChapters(chapters);
  const book: Book = { title, lang: first?.lang ?? "en", dir: first?.dir ?? "ltr", source: first?.address ?? pages[0]!.address, date: new Date(), chapters, images };

  if (formats.includes("pdf")) {
    await reporter.step("building_pdf");
    await deliver("pdf", wantsOriginal ? await joinOriginals(originals, title) : await printClean(browser, book, options));
  }
  if (formats.includes("epub")) {
    await reporter.step("building_epub");
    await deliver("epub", await buildEpub(browser, book));
  }

  const notes: ("whole_page_used" | "images_skipped")[] = [];
  if (chapters.some((chapter) => chapter.wholePage)) notes.push("whole_page_used");
  if (wantsClean && images.skipped) notes.push("images_skipped");
  return { result: "converted", title, notes, pages: outcomes };

  async function deliver(format: "pdf" | "epub", bytes: Uint8Array): Promise<void> {
    if (bytes.byteLength > job.maxFileMb * 1024 * 1024) throw new PageFailure("FILE_TOO_LARGE"); // CNV-13
    await reporter.upload(format, bytes);
  }
}
