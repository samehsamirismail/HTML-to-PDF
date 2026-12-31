import type { ConversionOptions } from "@app/shared";
import { PDFDocument } from "@cantoo/pdf-lib";
import type { Browser, Route } from "playwright";
import { fixBookmarks } from "./bookmarks.ts";
import type { Book } from "./convert.ts";
import { cleanStyle, fontFaces, fontFile, SANS } from "./document-style.ts";
import { cssString, escapeXml, shorten } from "./text.ts";

const ORIGIN = "https://doc.invalid";

/** Clean reading: one document for the whole job, printed once (OUT-01 to OUT-06). */
export async function printClean(browser: Browser, book: Book, options: ConversionOptions): Promise<Uint8Array> {
  const files = new Map(book.images.all.map((image) => [`/images/${image.name}`, image]));
  const html = cleanDocument(book, options);
  // The text came from a web page, so scripts are off and every request is answered from memory.
  const context = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: "block", acceptDownloads: false });
  try {
    await context.route("**/*", (route: Route) => {
      const url = new URL(route.request().url());
      if (url.origin !== ORIGIN) return route.abort();
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html; charset=utf-8", body: html });
      const image = files.get(url.pathname);
      if (image) return route.fulfill({ contentType: image.type, body: image.bytes });
      const font = fontFile(url.pathname);
      return font ? route.fulfill({ contentType: "font/woff2", body: font }) : route.abort();
    });
    const page = await context.newPage();
    await page.goto(ORIGIN, { waitUntil: "load", timeout: 120_000 });
    const bytes = await page.pdf({ preferCSSPageSize: true, printBackground: true, tagged: true, outline: true });
    const document = await PDFDocument.load(bytes, { updateMetadata: false });
    const parts = book.chapters.flatMap((chapter) => [chapter.title, ...chapter.headings.map((heading) => heading.text)]);
    fixBookmarks(document, book.chapters.length > 1 ? [book.title, ...parts] : [book.title, ...parts.slice(1)]);
    return await document.save();
  } finally {
    await context.close();
  }
}

const formatDate = (book: Book, lang: string) =>
  new Intl.DateTimeFormat(lang.startsWith("ar") ? "ar-u-ca-gregory-nu-latn" : "en-US", { dateStyle: "long", timeZone: "UTC" }).format(book.date);

export function cleanDocument(book: Book, options: ConversionOptions): string {
  const { chapters, title, lang, dir } = book;
  const several = chapters.length > 1;
  const date = formatDate(book, lang);
  const [start, end] = dir === "rtl" ? ["right", "left"] : ["left", "right"];
  // Each chapter shows its own source address at the foot of its pages (OUT-05).
  const pageRules = chapters.map(
    (chapter) => `@page ${chapter.id} { @bottom-${start} { content: ${cssString(shorten(chapter.address, 95))}; } }
.${chapter.id} { page: ${chapter.id}; }`,
  );
  const style = `${fontFaces}
${cleanStyle}
@page {
  size: ${options.pageSize} ${options.orientation}; margin: 20mm;
  font: 8pt ${SANS}; color: #51605a;
  @top-${start} { content: ${cssString(shorten(title, 90))}; }
  @top-${end} { content: ${cssString(date)}; }
  @bottom-${end} { content: counter(page) " / " counter(pages); }
}
${pageRules.join("\n")}
[dir] .source { font: 9pt/1.7 ${SANS}; color: #51605a; margin: -0.2em 0 2em; text-align: start; }
[dir] .title { font: 600 26pt/1.3 ${SANS}; margin: 0 0 0.4em; text-align: start; }
.contents { padding: 0; list-style: none; } .contents li { margin-bottom: 0.6em; }
.chapter + .chapter, .front + .chapter { break-before: page; }`;

  const link = (address: string) => `<a href="${escapeXml(address)}" dir="ltr">${escapeXml(address)}</a>`;
  const front = several
    ? `<section class="front" dir="${dir}"><h1 class="title">${escapeXml(title)}</h1><p class="source">${escapeXml(date)}</p>
<ol class="contents">${chapters.map((chapter) => `<li dir="${chapter.dir}"><a href="#${chapter.id}">${escapeXml(chapter.title)}</a></li>`).join("")}</ol></section>`
    : "";
  const parts = chapters.map((chapter) => {
    const heading = several ? chapter.title : title;
    return `<section class="chapter ${chapter.id}" lang="${escapeXml(chapter.lang)}" dir="${chapter.dir}">
<h1 id="${chapter.id}">${escapeXml(heading)}</h1><p class="source">${link(chapter.address)}${several ? "" : `<br>${escapeXml(date)}`}</p>
${chapter.body.outerHTML.replaceAll('src="images/', `src="${ORIGIN}/images/`)}</section>`;
  });
  return `<!DOCTYPE html><html lang="${escapeXml(lang)}" dir="${dir}"><head><meta charset="utf-8"><title>${escapeXml(title)}</title><style>${style}</style></head><body>${front}${parts.join("")}</body></html>`;
}
