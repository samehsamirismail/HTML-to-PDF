import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { pageKey, type ConversionOptions } from "@app/shared";
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFString } from "@cantoo/pdf-lib";
import type { Page } from "playwright";
import { fixBookmarks } from "./bookmarks.ts";
import { VIEWPORT, within } from "./browser.ts";
import { PageFailure } from "./report.ts";

type Printed = { bytes: Buffer; pageCount: number; headings: string[] };
export type Original = { title: string; keys: string[] } & Printed;

const PIXELS_PER_MM = 96 / 25.4;
const MARGIN = { side: 10, top: 10, bottom: 14 };
const PAPER = { A4: [210, 297], Letter: [215.9, 279.4] } as const;

/** Original layout: the page's own design, scaled to the width of the paper. */
export async function printOriginal(page: Page, options: ConversionOptions, pagesBefore: number): Promise<Printed> {
  const landscape = options.orientation === "landscape";
  const paper = PAPER[options.pageSize][landscape ? 1 : 0];
  const printable = (paper - 2 * MARGIN.side) * PIXELS_PER_MM;
  const late = () => new PageFailure("TOO_SLOW");

  // "screen" keeps the design that visitors see. Print styles often remove it.
  await page.emulateMedia({ media: "screen" });
  let width = landscape ? VIEWPORT.width : 1024;
  // A centered page moves its wide parts when the window grows, so measure again until it fits.
  for (let round = 0; round < 4; round++) {
    await page.setViewportSize({ width, height: VIEWPORT.height });
    const needed = Number(await within(20_000, page.evaluate(preparePage, pageStyle(options, pagesBefore)), late)) || width;
    if (needed <= width) break;
    width = Math.min(4000, Math.ceil(needed));
  }
  const scale = Math.min(1, Math.max(0.1, printable / width));

  const found = await within(5_000, page.evaluate(() => [...document.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6")].slice(0, 5000).map((heading) => heading.innerText)), late);
  const headings = Array.isArray(found) ? found.map(String) : [];
  const bytes = await within(120_000, page.pdf({ preferCSSPageSize: true, printBackground: true, tagged: true, outline: true, scale }), late);
  const printed = await PDFDocument.load(bytes, { updateMetadata: false });
  return { bytes, pageCount: printed.getPageCount(), headings };
}

const pageStyle = ({ pageSize, orientation, images }: ConversionOptions, pagesBefore: number) => `
@page {
  size: ${pageSize} ${orientation} !important;
  margin: ${MARGIN.top}mm ${MARGIN.side}mm ${MARGIN.bottom}mm !important;
  @bottom-center { content: counter(page); font: 8pt sans-serif; color: #51605a; }
}
html { counter-reset: page ${pagesBefore} !important; }
html, body { height: auto !important; max-height: none !important; overflow: visible !important; }
img, svg, video, canvas { max-width: 100% !important; }
pre { white-space: pre-wrap !important; overflow-wrap: anywhere !important; }
h1, h2, h3, h4, h5, h6 { break-after: avoid; }
tr, img, figure { break-inside: avoid; }
thead { display: table-header-group; break-inside: avoid; }
${images ? "" : "img, picture, video, canvas { display: none !important; } * { background-image: none !important; }"}`;

/** Runs inside the page. Returns the width the page needs. */
function preparePage(css: string): number {
  // An added style sheet object also works on pages whose security policy forbids <style>.
  const state = globalThis as { printSheet?: CSSStyleSheet };
  state.printSheet ??= new CSSStyleSheet();
  state.printSheet.replaceSync(css);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets.filter((sheet) => sheet !== state.printSheet), state.printSheet];
  // Chromium moves a scaled page off the paper when the direction is set on <html>.
  if (getComputedStyle(document.documentElement).direction === "rtl") {
    document.body.style.setProperty("direction", "rtl", "important");
    document.documentElement.style.setProperty("direction", "ltr", "important");
  }
  for (const element of document.querySelectorAll<HTMLElement>("body *")) {
    // Fixed elements would repeat on every sheet and cover the text.
    const { position, overflowX, overflowY } = getComputedStyle(element);
    if (position === "fixed") element.style.setProperty("position", "absolute", "important");
    if (position === "sticky") element.style.setProperty("position", "static", "important");
    // Paper cannot scroll, so boxes that scroll are opened up (OUT-01).
    if (/auto|scroll/.test(overflowX + overflowY)) {
      if (element.scrollHeight > element.clientHeight + 1) for (const side of ["height", "max-height"]) element.style.setProperty(side, side === "height" ? "auto" : "none", "important");
      element.style.setProperty("overflow", "visible", "important");
    }
  }
  for (const table of document.querySelectorAll("table")) {
    if (table.offsetWidth <= (table.parentElement?.clientWidth ?? innerWidth) + 1) continue;
    table.style.setProperty("width", "100%", "important");
    table.style.setProperty("min-width", "0", "important");
    for (const cell of table.querySelectorAll<HTMLElement>("th, td")) {
      cell.style.setProperty("overflow-wrap", "anywhere", "important");
      cell.style.setProperty("white-space", "normal", "important");
      cell.style.setProperty("min-width", "0", "important");
    }
  }
  return document.documentElement.scrollWidth;
}

/** Joins the pages in order, and points links between them at the right sheet (OUT-04). */
export async function joinOriginals(originals: Original[], title: string): Promise<Uint8Array> {
  const document = await PDFDocument.load(originals.length > 1 ? await merge(originals) : originals[0]!.bytes, { updateMetadata: false });
  document.setTitle(title);
  fixBookmarks(document, originals.flatMap((original) => original.headings));
  const starts = new Map<string, number>();
  let start = 0;
  for (const { keys, pageCount } of originals) {
    for (const key of keys) if (!starts.has(key)) starts.set(key, start);
    start += pageCount;
  }
  const pages = document.getPages();
  for (const page of originals.length > 1 ? pages : []) {
    const annotations = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
    for (let index = 0; index < (annotations?.size() ?? 0); index++) {
      const annotation = annotations!.lookupMaybe(index, PDFDict);
      const action = annotation?.lookupMaybe(PDFName.of("A"), PDFDict);
      const uri = action?.lookup(PDFName.of("URI"));
      if (!annotation || !(uri instanceof PDFString || uri instanceof PDFHexString)) continue;
      const address = URL.parse(uri.decodeText());
      const target = address && /^https?:$/.test(address.protocol) ? starts.get(pageKey(address.href)) : undefined;
      if (target === undefined) continue;
      annotation.delete(PDFName.of("A"));
      annotation.set(PDFName.of("Dest"), document.context.obj([pages[target]!.ref, "XYZ", null, null, null]));
    }
  }
  return document.save();
}

async function merge(originals: Original[]): Promise<Buffer> {
  const folder = await mkdtemp(path.join(tmpdir(), "merge-"));
  try {
    const output = path.join(folder, "all.pdf");
    const inputs = await Promise.all(
      originals.map(async ({ bytes }, index) => {
        const file = path.join(folder, `${index}.pdf`);
        await writeFile(file, bytes);
        return ["-i", file];
      }),
    );
    const jar = process.env.PDFBOX_JAR || "/opt/pdfbox/pdfbox-app.jar";
    await promisify(execFile)("java", ["-Xmx512m", `-Djava.io.tmpdir=${folder}`, "-jar", jar, "merge", ...inputs.flat(), "-o", output], { timeout: 120_000 });
    return await readFile(output);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
