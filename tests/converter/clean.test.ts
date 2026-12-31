import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { start } from "../support/converter.ts";
import { epubParts, epubProblems, pdfFacts, pdfText, pdfWords } from "../support/files.ts";

let kit: Awaited<ReturnType<typeof start>>;
beforeAll(async () => void (kit = await start()));
afterAll(() => kit.stop());

const both = ["pdf", "epub"] as const;

test("CNV-02, OUT-05, OUT-06: a clean PDF keeps the article and drops the rest", async () => {
  const { pdf, result } = await kit.run(["article.html"], ["pdf"]);
  expect(result).toMatchObject({ result: "converted", title: "How paper sizes work", notes: [] });
  const text = (await pdfText(pdf!)).join("\n");
  expect(text).toContain("The A series");
  expect(text).toContain("console.log(aSize(4))");
  expect(text).not.toMatch(/ADVERTISEMENT-MARKER|COOKIE-MARKER|Sample pages for the converter/);
  expect(text).toContain("http://samples.test/article.html");
  expect(text).toContain(String(new Date().getUTCFullYear()));
  expect(text).toMatch(/1\s*\/\s*2/);
  const facts = await pdfFacts(pdf!);
  expect(facts).toMatchObject({ tagged: true, title: "How paper sizes work", size: [595, 842], scripts: false });
  expect(facts.bookmarks).toEqual(["How paper sizes work", "The A series", "Why the ratio matters", "Letter and Legal", "Work out a size"]);
  expect(facts.links).toContain("https://www.iso.org/standard/36631.html");
  expect(facts.inner).toBeGreaterThan(0);
});

test("CNV-03, CNV-04: paper, orientation, title and images follow the options", async () => {
  const { pdf, epub, result } = await kit.run(["article.html"], [...both], { pageSize: "Letter", orientation: "landscape", title: 'My "own" \\ title', images: false });
  expect(result).toMatchObject({ title: 'My "own" \\ title', notes: [] });
  expect(await pdfFacts(pdf!)).toMatchObject({ size: [792, 612], title: 'My "own" \\ title' });
  expect((await pdfText(pdf!))[0]).toContain('My "own" \\ title');
  const { names, text } = await epubParts(epub!);
  expect(names.filter((name) => name.includes("images/"))).toEqual(["EPUB/images/cover.jpg"]);
  expect(text["package.opf"]).toContain("My &quot;own&quot; \\ title");
});

test("OUT-01, OUT-02: wide tables and long lines fit, and header rows repeat", async () => {
  for (const layout of ["clean", "original"] as const) {
    const { pdf } = await kit.run(["tables.html"], ["pdf"], { layout });
    const words = await pdfWords(pdf!);
    expect(words.filter((word) => word.left < 0 || word.right > word.width)).toEqual([]);
    const text = (await pdfText(pdf!)).join("\n");
    for (const mark of [layout === "clean" ? "R4C14" : "R4C1", "END-120", "ADDRESS-END"]) expect(text.replace(/\s+/g, "")).toContain(mark);
    expect(text.replace(/\s+/g, "")).toContain("size-29");
    // Some sites make words in code samples into buttons, to explain them on hover.
    expect(text).toMatch(layout === "clean" ? /const hoverWord = 1;/ : /hoverWord/);
    if (layout === "clean") expect(text).not.toContain("COPY-BUTTON");
    const sheets = (await pdfText(pdf!)).filter((sheet) => sheet.includes("END-"));
    for (const sheet of sheets.slice(0, -1)) expect(sheet).toContain("HEADER-NUMBER");
  }
});

test("CNV-05: content written by scripts, shadow trees and late images are included", async () => {
  const { pdf, epub } = await kit.run(["scripted.html"], [...both]);
  const text = (await pdfText(pdf!)).join("\n");
  for (const mark of ["SCRIPT-MARKER", "SHADOW-MARKER", "LATE-TEXT"]) expect(text).toContain(mark);
  expect((await epubParts(epub!)).names).toContain("EPUB/images/image-1.png");
});

test("US-08, OUT-09: Arabic pages keep their direction", async () => {
  const { pdf, epub } = await kit.run(["arabic.html"], [...both]);
  const words = await pdfWords(pdf!);
  const heading = words.find((word) => word.text.includes("السلسلة") || [...word.text].reverse().join("").includes("السلسلة"))!;
  expect(heading.right).toBeGreaterThan(heading.width * 0.8);
  // In a mirrored table the first column is on the right.
  expect(words.find((word) => word.text === "148")!.left).toBeGreaterThan(words.findLast((word) => word.text === "210")!.left);
  const { text } = await epubParts(epub!);
  expect(text["package.opf"]).toContain('page-progression-direction="rtl"');
  expect(text["package.opf"]).toContain("<dc:language>ar</dc:language>");
  expect(text["chapter-1.xhtml"]).toMatch(/<html[^>]* lang="ar"[^>]* dir="rtl"/);
  expect(await epubProblems(epub!)).toEqual([]);
});

test("INT-06, OUT-07, OUT-08: untidy pages still give a valid EPUB with nothing from outside", async () => {
  const { epub, result } = await kit.run(["messy.html"], ["epub"]);
  expect(result).toMatchObject({ notes: ["images_skipped"] });
  expect(await epubProblems(epub!)).toEqual([]);
  const { text } = await epubParts(epub!);
  const chapter = text["chapter-1.xhtml"]!;
  for (const mark of ["LINKED-MARKER", "DIV-IN-SPAN", "PARAGRAPH-IN-LIST", "GOOD-DEFINITION", "TH-IN-BODY", "BUTTON-HEADING"]) expect(chapter).toContain(mark);
  expect(chapter).not.toMatch(/BUTTON-DROPPED|PICTURE-MISSING|<script|javascript:|src="http/);
  expect(Object.values(text).join("")).not.toMatch(/<script|@import|url\(/);
});

test("SEC-18, SEC-20: a hostile page cannot reach the network, run in the file or change it", async () => {
  const { pdf, epub, result } = await kit.run(["hostile.html"], [...both]);
  expect(result).toMatchObject({ result: "converted", title: '"; } body { display: none } </style><script>document.title="owned"</script>' });
  const text = (await pdfText(pdf!)).join("\n");
  expect(text).toContain("HOSTILE-END");
  expect(text).toMatch(/Nothing\s+reached\./);
  expect(text).not.toContain("LEAK-");
  const hosts = kit.site.elsewhere.map(({ host }) => host);
  for (const host of ["127.0.0.1:3000", "localhost", "169.254.169.254", "192.168.1.1", "[::1]"]) expect(hosts).toContain(host);
  expect(new Set(kit.site.elsewhere.map(({ status }) => status))).toEqual(new Set([403]));
  expect(await pdfFacts(pdf!)).toMatchObject({ scripts: false, pages: 1 });
  expect(await epubProblems(epub!)).toEqual([]);
  expect((await epubParts(epub!)).text["chapter-1.xhtml"]).not.toMatch(/<script|onerror|onload|javascript:|<iframe/);
});

describe("several pages", () => {
  test("MUL-04, MUL-05, MUL-06, OUT-04, D-12: chapters, skipped pages, pauses and links between chapters", async () => {
    kit.site.seen.length = 0;
    const { pdf, epub, result, steps } = await kit.run(["index.html", "article.html", "missing.html", "private/notes.html", "arabic.html"], [...both], { title: "The paper handbook" });
    expect(result).toMatchObject({
      result: "converted",
      pages: [null, null, "PAGE_NOT_FOUND", "ROBOTS_DISALLOWED", null].map((errorCode, position) => ({ position, errorCode })),
    });
    expect(steps).toEqual(["opening", "building_pdf", "building_epub"]);
    const facts = await pdfFacts(pdf!);
    expect(facts.bookmarks.filter((title) => /^(How paper sizes work|كيف تعمل مقاسات الورق)$/.test(title))).toHaveLength(2);
    expect(facts.links).not.toContain("http://samples.test/article.html#series");
    const { text } = await epubParts(epub!);
    expect(text["nav.xhtml"]!.match(/href="chapter-\d\.xhtml"/g)).toEqual(['href="chapter-1.xhtml"', 'href="chapter-2.xhtml"', 'href="chapter-3.xhtml"']);
    expect(text["chapter-1.xhtml"]).toMatch(/href="chapter-2\.xhtml#c2-\d+">The A series/);
    expect(text["chapter-1.xhtml"]).toContain('href="http://samples.test/tables.html"');
    expect(await epubProblems(epub!)).toEqual([]);
    expect(kit.site.seen.some(({ path }) => path.startsWith("/private"))).toBe(false);
    const opened = kit.site.seen.filter(({ path }) => /(index|article)\.html/.test(path));
    expect(opened[1]!.at - opened[0]!.at).toBeGreaterThan(1000);
    expect(opened[0]!.agent).toMatch(/HTML-to-PDF\/\d/);
  });

  test("OUT-04, OUT-05: original layout joins pages with one numbering and inner links", async () => {
    const { pdf } = await kit.run(["article.html", "arabic.html"], ["pdf"], { layout: "original" });
    const text = await pdfText(pdf!);
    expect(text.join("\n")).toContain("Buy two reams");
    expect(text.map((sheet) => sheet.trim().split("\n").at(-1)!.trim())).toEqual(text.map((_, index) => String(index + 1)));
    const facts = await pdfFacts(pdf!);
    expect(facts.tagged).toBe(true);
    expect(facts.links).not.toContain("http://samples.test/arabic.html");
    expect(facts.inner).toBeGreaterThan(0);
    expect(facts.bookmarks).toContain("كيف تعمل مقاسات الورق");
  });

  test("MUL-05: a job fails when every page fails", async () => {
    expect((await kit.run(["missing.html", "status/500"], ["pdf"])).result).toMatchObject({ result: "failed", errorCode: "PAGE_NOT_FOUND" });
  });
});

test("CNV-06: the whole page is used when no main content is found", async () => {
  const { result } = await kit.run(["index.html"], ["epub"]);
  expect(result.result).toBe("converted");
  expect((await kit.run(["empty.html"], ["epub"])).result).toMatchObject({ result: "failed", errorCode: "NO_CONTENT" });
});

test("CNV-13: a file over the limit fails", async () => {
  expect((await kit.run(["article.html"], ["pdf"], {}, { maxFileMb: 0.001 })).result).toMatchObject({ errorCode: "FILE_TOO_LARGE" });
});

test("SEC-19: cookies do not pass from one job to the next", async () => {
  await kit.run(["cookie.html"], ["pdf"]);
  const { pdf } = await kit.run(["cookie.html"], ["pdf"]);
  expect((await pdfText(pdf!)).join("")).toContain("COOKIE-VALUE none");
});
