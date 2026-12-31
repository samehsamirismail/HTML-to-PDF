import type { Page } from "playwright";
import { within } from "./browser.ts";
import { PageFailure } from "./report.ts";
import { directionOf, languageOf, oneLine } from "./text.ts";

export type Captured = { html: string; title: string; lang: string; dir: "ltr" | "rtl" };

/** Reads what the page shows into plain HTML. Hidden elements are left out, because class names do not survive the cleaning. */
export async function capture(page: Page): Promise<Captured> {
  const late = () => new PageFailure("TOO_SLOW");
  const found = await within(30_000, page.evaluate(readPage), late);
  const title = await within(5_000, page.evaluate(readTitle), late);
  const dir = directionOf(String(found.text), String(found.dir));
  return { html: String(found.html), title: oneLine(String(title)), lang: languageOf(String(found.lang), String(found.text), dir), dir };
}

/** Runs inside the page. "Heading | Site name" becomes "Heading". */
export function readTitle(): string {
  const heading = (document.querySelector<HTMLElement>("h1")?.innerText ?? "").replace(/\s+/g, " ").trim();
  return !document.title || (heading.length > 3 && document.title.includes(heading)) ? heading : document.title;
}

/** Runs inside the page, so it can use nothing from this file. */
function readPage() {
  const out = document.implementation.createHTMLDocument("");
  const dropped = new Set(["script", "style", "noscript", "template", "iframe", "object", "embed", "video", "audio", "input", "select", "textarea", "source", "track", "link", "map", "dialog"]);
  const kept = ["id", "class", "role", "href", "alt", "title", "lang", "colspan", "rowspan", "scope", "start", "reversed", "value", "datetime", "itemprop"];

  const allText = (document.body.textContent ?? "").length;

  const picture = (source: string, from: Element, width: number) => {
    const image = out.createElement("img");
    image.setAttribute("src", source);
    image.setAttribute("alt", from.getAttribute("alt") ?? from.getAttribute("aria-label") ?? from.querySelector("title")?.textContent ?? "");
    if (width) image.setAttribute("width", String(Math.round(width)));
    return image;
  };

  const drawing = (element: Element, tag: string, box: DOMRect): Node | null => {
    // Small drawings are icons.
    if (box.width < 64 || box.height < 48) return null;
    try {
      if (tag === "canvas") return picture((element as HTMLCanvasElement).toDataURL("image/png"), element, box.width);
      const copy = element.cloneNode(true) as SVGElement;
      copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      copy.setAttribute("width", String(box.width));
      copy.setAttribute("height", String(box.height));
      copy.setAttribute("color", getComputedStyle(element).color);
      return picture(`data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`, element, box.width);
    } catch {
      return null;
    }
  };

  const copyChildren = (from: Element, to: Node, direction: string, depth: number) => {
    const root = from.shadowRoot;
    const children = root ? root.childNodes : from instanceof HTMLSlotElement && from.assignedNodes().length ? from.assignedNodes() : from.childNodes;
    for (const child of children) {
      const copy = copyNode(child, direction, depth + 1);
      if (copy) to.appendChild(copy);
    }
  };

  const copyNode = (node: Node, direction: string, depth: number): Node | null => {
    if (node.nodeType === Node.TEXT_NODE) return out.createTextNode(node.nodeValue ?? "");
    if (!(node instanceof Element) || depth > 400) return null;
    const tag = node.localName;
    if (dropped.has(tag)) return null;
    const style = getComputedStyle(node);
    if (style.display === "none" || style.visibility !== "visible") return null;
    const box = node.getBoundingClientRect();
    if (tag === "img") {
      const image = node as HTMLImageElement;
      const source = image.currentSrc || image.src;
      return source && image.naturalWidth !== 1 && !(box.width > 0 && box.width < 3) ? picture(source, node, box.width) : null;
    }
    if (tag === "svg" || tag === "canvas") return drawing(node, tag, box);
    // Cookie notices, chat windows and pop-ups float above the text (CNV-02).
    if (style.position === "fixed" && (node.textContent ?? "").length < allText / 2) return null;
    // Text meant only for screen readers, and formulas that repeat a picture.
    if (style.position === "absolute" && box.width <= 1.5 && box.height <= 1.5 && style.overflow !== "visible") return null;
    if (tag === "math") return out.createTextNode(node.querySelector("annotation[encoding='application/x-tex']")?.textContent?.trim() ?? node.textContent ?? "");
    // Buttons are controls, except those that hold words of a heading, a sentence or a code sample.
    if (tag === "button" && !node.closest("h1,h2,h3,h4,h5,h6,p,code") && !node.querySelector("img")) return null;

    let name = tag;
    if (tag === "button" || tag === "slot" || tag === "font") name = "span";
    else if (tag.includes("-")) name = style.display.startsWith("inline") || style.display === "contents" ? "span" : "div";
    const copy = out.createElement(name);
    for (const attribute of kept) {
      const value = node.getAttribute(attribute);
      if (value !== null) copy.setAttribute(attribute, value);
    }
    if (tag === "a") {
      const link = (node as HTMLAnchorElement).href;
      if (typeof link === "string" && link) copy.setAttribute("href", link);
      if (!node.id && node.getAttribute("name")) copy.id = node.getAttribute("name")!;
    }
    if (style.direction !== direction) copy.setAttribute("dir", style.direction);
    copyChildren(node, copy, style.direction, depth);
    return copy;
  };

  const { lang } = document.documentElement;
  const dir = getComputedStyle(document.body).direction;
  for (const tag of document.querySelectorAll("head meta[content]")) {
    const meta = out.createElement("meta");
    for (const name of ["name", "property", "content"]) if (tag.hasAttribute(name)) meta.setAttribute(name, tag.getAttribute(name)!);
    out.head.appendChild(meta);
  }
  out.title = document.title;
  const body = copyNode(document.body, dir, 0) as HTMLElement | null;
  if (body) out.body.replaceWith(body);
  return { html: out.documentElement.outerHTML, lang, dir, text: (document.body.innerText ?? "").slice(0, 100_000) };
}
