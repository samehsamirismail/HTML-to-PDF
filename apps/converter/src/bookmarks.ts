import { PDFDict, PDFHexString, PDFName, PDFString, type PDFDocument } from "@cantoo/pdf-lib";
import { oneLine } from "./text.ts";

/** The letters of a text in a fixed order, so that a text with its words in another order gives the same result. */
const letters = (text: string) => Array.from(text.replace(/\s+/g, "")).sort().join("");

/**
 * Chromium makes the bookmarks, but writes Arabic words in reverse order, and writes a text
 * twice when its heading moved to the next sheet. This puts the real heading texts back (OUT-06, OUT-09).
 */
export function fixBookmarks(document: PDFDocument, headings: string[]): void {
  const texts = headings.map(oneLine).filter(Boolean);
  const keys = texts.map(letters);
  let next = 0;
  const walk = (parent?: PDFDict) => {
    for (let item = parent?.lookupMaybe(PDFName.of("First"), PDFDict); item; item = item.lookupMaybe(PDFName.of("Next"), PDFDict)) {
      const title = item.lookup(PDFName.of("Title"));
      if (title instanceof PDFString || title instanceof PDFHexString) {
        const found = letters(title.decodeText());
        const index = keys.findIndex((key, at) => at >= next && [1, 2, 3].some((times) => letters(key.repeat(times)) === found));
        if (index >= 0) {
          item.set(PDFName.of("Title"), PDFHexString.fromText(texts[index]!));
          next = index + 1;
        }
      }
      walk(item);
    }
  };
  walk(document.catalog.lookupMaybe(PDFName.of("Outlines"), PDFDict));
}
