import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFString } from "@cantoo/pdf-lib";

const run = promisify(execFile);

async function withFile<T>(bytes: Uint8Array, name: string, use: (file: string) => Promise<T>): Promise<T> {
  const folder = await mkdtemp(path.join(tmpdir(), "file-"));
  try {
    const file = path.join(folder, name);
    await writeFile(file, bytes);
    return await use(file);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** Text of each sheet. */
export const pdfText = (bytes: Uint8Array) =>
  withFile(bytes, "a.pdf", async (file) => (await run("pdftotext", ["-layout", file, "-"], { maxBuffer: 50e6 })).stdout.replace(/[\u200e\u200f\u202a-\u202e]/g, "").split("\f").slice(0, -1));

/** Words with their position, to find text outside the paper. */
export const pdfWords = (bytes: Uint8Array) =>
  withFile(bytes, "a.pdf", async (file) => {
    const { stdout } = await run("pdftotext", ["-bbox", file, "-"], { maxBuffer: 50e6 });
    let width = 0;
    const words: { text: string; left: number; right: number; width: number }[] = [];
    for (const line of stdout.split("\n")) {
      const page = /<page width="([\d.]+)"/.exec(line);
      if (page) width = Number(page[1]);
      const word = /<word xMin="(-?[\d.]+)".* xMax="(-?[\d.]+)".*>(.*)<\/word>/.exec(line);
      if (word) words.push({ left: Number(word[1]), right: Number(word[2]), text: word[3]!, width });
    }
    return words;
  });

export async function pdfFacts(bytes: Uint8Array) {
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  const { catalog, context } = document;
  const bookmarks: string[] = [];
  const walk = (item?: PDFDict) => {
    for (let node = item?.lookupMaybe(PDFName.of("First"), PDFDict); node; node = node.lookupMaybe(PDFName.of("Next"), PDFDict)) {
      const title = node.lookup(PDFName.of("Title"));
      if (title instanceof PDFString || title instanceof PDFHexString) bookmarks.push(title.decodeText());
      walk(node);
    }
  };
  walk(catalog.lookupMaybe(PDFName.of("Outlines"), PDFDict));
  const links: string[] = [];
  let inner = 0;
  for (const page of document.getPages()) {
    const annotations = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
    for (let index = 0; index < (annotations?.size() ?? 0); index++) {
      const annotation = annotations!.lookup(index, PDFDict);
      const uri = annotation.lookupMaybe(PDFName.of("A"), PDFDict)?.lookup(PDFName.of("URI"));
      if (uri instanceof PDFString || uri instanceof PDFHexString) links.push(uri.decodeText());
      else if (annotation.has(PDFName.of("Dest"))) inner++;
    }
  }
  const { width, height } = document.getPage(0).getSize();
  return {
    pages: document.getPageCount(),
    title: document.getTitle(),
    tagged: catalog.has(PDFName.of("StructTreeRoot")) && String(catalog.lookup(PDFName.of("MarkInfo"))).includes("true"),
    bookmarks,
    links,
    inner,
    size: [Math.round(width), Math.round(height)],
    scripts: context.enumerateIndirectObjects().some(([, object]) => /\/(JavaScript|JS|Launch|OpenAction)\b/.test(object instanceof PDFDict ? object.toString() : "")),
  };
}

/** INT-06. Returns EPUBCheck's errors and warnings. */
export const epubProblems = (bytes: Uint8Array) =>
  withFile(bytes, "a.epub", async (file) => {
    const jar = process.env.EPUBCHECK_JAR || "/opt/epubcheck/epubcheck.jar";
    const { stdout, stderr } = await run("java", ["-jar", jar, file]).catch((error) => error as { stdout: string; stderr: string });
    const output = stdout + stderr;
    if (!/Messages: /.test(output)) throw new Error(`EPUBCheck did not run: ${output.slice(0, 500)}`);
    return output.split("\n").filter((line) => /^(FATAL|ERROR|WARNING)/.test(line));
  });

export const epubParts = (bytes: Uint8Array) =>
  withFile(bytes, "a.epub", async (file) => {
    const folder = path.join(path.dirname(file), "out");
    await run("unzip", ["-q", file, "-d", folder]);
    const names = (await run("unzip", ["-Z1", file])).stdout.trim().split("\n");
    const text: Record<string, string> = {};
    for (const name of names) if (/\.(xhtml|opf|css)$/.test(name)) text[name.replace("EPUB/", "")] = await readFile(path.join(folder, name), "utf8");
    return { names, text };
  });
