import { randomUUID } from "node:crypto";
import { buffer } from "node:stream/consumers";
import { JSDOM } from "jsdom";
import type { Browser } from "playwright";
import yazl from "yazl";
import type { Book } from "./convert.ts";
import type { Chapter } from "./extract.ts";
import { fontFaces, fontFile, SANS } from "./document-style.ts";
import { escapeXml, shorten } from "./text.ts";

/** Few rules, so the reader's own font and size settings win. */
const STYLE = `
img { max-width: 100%; height: auto; }
figure { margin: 1em 0; } figcaption { font-size: 0.85em; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 0.85em; text-align: left; }
table { border-collapse: collapse; width: 100%; font-size: 0.85em; } .wide { font-size: 0.7em; } .widest { font-size: 0.6em; }
th, td { border: 1px solid; padding: 0.25em 0.4em; text-align: start; vertical-align: top; }
blockquote { margin-inline: 1.5em 0; }
h1, h2, h3, h4, h5, h6 { break-after: avoid; line-height: 1.3; }
.source { font-size: 0.85em; overflow-wrap: anywhere; }
.cover { margin: 0; text-align: center; } .cover img { max-height: 100vh; }
`;

/** EPUB 3.3 (OUT-07, OUT-08). */
export async function buildEpub(browser: Browser, book: Book): Promise<Buffer> {
  const { chapters, title, lang, dir } = book;
  const cover = await drawCover(browser, book);
  const used = new Set(chapters.flatMap(({ body }) => [...body.querySelectorAll("img")].map((image) => image.getAttribute("src")!.slice("images/".length))));
  const images = book.images.all.filter((image) => used.has(image.name));

  const zip = new yazl.ZipFile();
  // The file type must come first, uncompressed and without extra fields.
  const add = (name: string, content: string | Buffer, compress = true) => zip.addBuffer(Buffer.from(content), name, { compress, mtime: book.date, forceDosTimestamp: true });
  add("mimetype", "application/epub+zip", false);
  add(
    "META-INF/container.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="EPUB/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
  );
  const file = (chapter: Chapter) => `chapter-${chapter.id.slice(1)}.xhtml`;
  add(
    "EPUB/package.opf",
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id" xml:lang="${escapeXml(lang)}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="id">urn:uuid:${randomUUID()}</dc:identifier>
<dc:title dir="${dir}">${escapeXml(title)}</dc:title>
${[...new Set(chapters.map((chapter) => chapter.lang))].map((value) => `<dc:language>${escapeXml(value)}</dc:language>`).join("\n")}
${chapters.map((chapter) => `<dc:source>${escapeXml(chapter.address)}</dc:source>`).join("\n")}
<meta property="dcterms:modified">${book.date.toISOString().slice(0, 19)}Z</meta>
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="style" href="style.css" media-type="text/css"/>
<item id="cover-image" href="images/cover.jpg" media-type="image/jpeg" properties="cover-image"/>
<item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>
${chapters.map((chapter) => `<item id="${chapter.id}" href="${file(chapter)}" media-type="application/xhtml+xml"/>`).join("\n")}
${images.map((image) => `<item id="${image.name.replace(".", "-")}" href="images/${image.name}" media-type="${image.type}"/>`).join("\n")}
</manifest>
<spine page-progression-direction="${dir}">
<itemref idref="cover"/>
<itemref idref="nav"/>
${chapters.map((chapter) => `<itemref idref="${chapter.id}"/>`).join("\n")}
</spine>
</package>`,
  );
  const document = (language: string, direction: string, heading: string, body: string) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${escapeXml(language)}" xml:lang="${escapeXml(language)}" dir="${direction}">
<head><title>${escapeXml(heading)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>${body}</body>
</html>`;
  add("EPUB/style.css", STYLE);
  add("EPUB/cover.xhtml", document(lang, dir, title, `<div class="cover"><img src="images/cover.jpg" alt="${escapeXml(title)}"/></div>`));
  const entry = (chapter: Chapter) => {
    const parts = chapter.headings.filter((heading) => heading.level === 2);
    const inner = parts.map((part) => `<li><a href="${file(chapter)}#${part.id}">${escapeXml(part.text)}</a></li>`).join("");
    return `<li dir="${chapter.dir}"><a href="${file(chapter)}">${escapeXml(chapters.length > 1 ? chapter.title : title)}</a>${inner && `<ol>${inner}</ol>`}</li>`;
  };
  const contents = lang.startsWith("ar") ? "المحتويات" : "Contents";
  add("EPUB/nav.xhtml", document(lang, dir, contents, `<nav epub:type="toc" id="toc"><h1>${contents}</h1><ol>${chapters.map(entry).join("")}</ol></nav>`));

  const { XMLSerializer } = new JSDOM("").window;
  for (const chapter of chapters) {
    const body = chapter.body.cloneNode(true) as HTMLElement;
    for (const link of body.querySelectorAll('a[href^="#"]')) {
      const id = link.getAttribute("href")!.slice(1);
      link.setAttribute("href", `chapter-${id.split("-")[0]!.slice(1)}.xhtml${id.includes("-") ? `#${id}` : ""}`);
    }
    for (const element of body.querySelectorAll("[lang]")) element.setAttribute("xml:lang", element.getAttribute("lang")!);
    const heading = chapters.length > 1 ? chapter.title : title;
    const address = escapeXml(chapter.address);
    add(
      `EPUB/${file(chapter)}`,
      document(
        chapter.lang,
        chapter.dir,
        heading,
        `<h1>${escapeXml(heading)}</h1><p class="source" dir="ltr"><a href="${address}">${address}</a></p>${new XMLSerializer().serializeToString(body)}`,
      ),
    );
  }
  add("EPUB/images/cover.jpg", cover, false);
  for (const image of images) add(`EPUB/images/${image.name}`, image.bytes, false);
  zip.end();
  return buffer(zip.outputStream);
}

/** A plain cover with the title, in the proportions that e-book shops use (5:8). */
async function drawCover(browser: Browser, { title, source, lang, dir }: Book): Promise<Buffer> {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1000, height: 1600 } });
  try {
    const text = shorten(title, 180);
    const size = text.length > 100 ? 60 : text.length > 50 ? 76 : 96;
    const html = `<!DOCTYPE html><html lang="${escapeXml(lang)}" dir="${dir}"><meta charset="utf-8"><style>${fontFaces}
body { margin: 0; height: 1600px; background: #0f4337; color: #fff; font-family: ${SANS}; display: grid; align-content: space-between; box-sizing: border-box; padding: 140px 100px; }
h1 { font-weight: 600; font-size: ${size}px; line-height: 1.35; margin: 0; overflow-wrap: anywhere; } p { font-size: 36px; margin: 0; direction: ltr; text-align: ${dir === "rtl" ? "right" : "left"}; }
</style><h1>${escapeXml(text)}</h1><p>${escapeXml(new URL(source).hostname)}</p></html>`;
    await context.route("**/*", (route) => {
      const { pathname } = new URL(route.request().url());
      const font = fontFile(pathname);
      if (pathname === "/") return route.fulfill({ contentType: "text/html; charset=utf-8", body: html });
      return font ? route.fulfill({ contentType: "font/woff2", body: font }) : route.abort();
    });
    const page = await context.newPage();
    await page.goto("https://doc.invalid/");
    return await page.screenshot({ type: "jpeg", quality: 85 });
  } finally {
    await context.close();
  }
}
