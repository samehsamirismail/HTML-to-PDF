import { JSDOM } from "jsdom";
import type { Heading } from "./extract.ts";
import type { ImageStore } from "./images.ts";
import { oneLine, xmlSafe } from "./text.ts";

// Web pages nest elements in ways that EPUB does not allow, such as a heading in a link
// or a paragraph in a span. This file writes the cleaned page again from nothing, with
// only the elements and attributes named here (OUT-07).

const HEADING = /^h[1-6]$/;
/** Inline elements that are kept, and what they become. Any other inline element is replaced by its content. */
const INLINE: Record<string, string> = Object.fromEntries(
  "a abbr b bdi bdo cite code del dfn em i ins kbd mark q s samp small strong sub sup u var".split(" ").map((tag) => [tag, tag]),
);
INLINE.strike = "s";
INLINE.tt = "code";
const BLOCK = new Set(
  "article aside blockquote center dd details div dl dt figcaption figure footer h1 h2 h3 h4 h5 h6 header hr li main menu nav ol p pre section summary table tbody td tfoot th thead tr ul caption".split(" "),
);

type Options = { id: string; title: string; dir: "ltr" | "rtl"; lang: string; address: string; images: ImageStore };
type Rebuilt = { body: HTMLElement; headings: Heading[]; anchor: (fragment: string) => string | null };

export async function rebuild(from: HTMLElement, options: Options): Promise<Rebuilt> {
  const { document } = new JSDOM("").window;
  const anchors = new Map<string, Element>();
  let waiting: string[] = [];
  let lastId = 0;

  const create = (tag: string, source?: Element): HTMLElement => {
    const element = document.createElement(tag);
    if (source) note(source);
    for (const id of waiting) if (!anchors.has(id)) anchors.set(id, element);
    waiting = [];
    if (source) {
      const dir = source.getAttribute("dir");
      if (dir === "ltr" || dir === "rtl") element.dir = dir;
      const lang = source.getAttribute("lang");
      if (lang && /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(lang)) element.lang = lang;
    }
    return element;
  };
  const note = (source: Element) => source.id && waiting.push(source.id);
  const name = (element: Element) => (element.id ||= `${options.id}-${++lastId}`);

  const isElement = (node: Node): node is Element => node.nodeType === 1;
  const hasBlock = (element: Element): boolean => [...element.children].some((child) => BLOCK.has(child.localName) || hasBlock(child));

  /** Copies inline content. Blocks inside it lose their box, with a space or line break in place of it. */
  const inline = (nodes: Iterable<Node>, to: Element, blockGap: string, inLink = false): void => {
    for (const node of nodes) {
      if (node.nodeType === 3) {
        to.append(xmlSafe(node.nodeValue ?? ""));
      } else if (isElement(node)) {
        const tag = node.localName;
        if (tag === "br") to.append(blockGap === "\n" ? "\n" : create("br"));
        else if (tag === "wbr") to.append(create("wbr"));
        else if (tag === "img") {
          const image = picture(node);
          if (image) to.append(image);
        } else if (tag === "ruby") {
          for (const mark of node.querySelectorAll("rp")) mark.remove();
          for (const reading of node.querySelectorAll("rt")) reading.replaceWith(` (${reading.textContent}) `);
          inline(node.childNodes, to, blockGap, inLink);
        } else {
          const link = tag === "a" && !inLink ? linkTarget(node.getAttribute("href")) : null;
          const target = tag === "a" ? (link ? "a" : undefined) : INLINE[tag];
          const directed = node.getAttribute("dir") || node.getAttribute("lang");
          const isBlock = BLOCK.has(tag);
          let into = to;
          if (target || (directed && !isBlock)) {
            into = create(target ?? "span", node);
            if (link) into.setAttribute("href", link);
            to.append(into);
          } else {
            note(node);
          }
          if (isBlock && to.textContent) to.append(blockGap);
          inline(node.childNodes, into, blockGap, inLink || Boolean(link));
          if (isBlock) to.append(blockGap);
        }
      }
    }
  };

  const wrap = (shell: Element, inner: Node[]): Element => {
    const copy = shell.cloneNode(false) as Element;
    copy.append(...inner);
    return copy;
  };

  const picture = (source: Element): HTMLElement | null => {
    const src = source.getAttribute("src");
    if (!src || !options.images.enabled) return null;
    const image = create("img", source);
    image.setAttribute("src", src);
    image.setAttribute("alt", oneLine(source.getAttribute("alt") ?? "").slice(0, 1000));
    const width = Number(source.getAttribute("width"));
    if (Number.isInteger(width) && width > 0 && width < 5000) image.setAttribute("width", String(width));
    return image;
  };

  /**
   * Copies mixed content into an element that takes blocks. Inline content next to blocks goes
   * into paragraphs. With `bare`, content that is only inline is added without a paragraph.
   */
  const flow = (nodes: Iterable<Node>, to: Element, bare = false): void => {
    const start = to.childNodes.length;
    let line: HTMLElement | null = null;
    let lines = 0;
    const end = () => {
      if (!line) return;
      if (line.textContent!.trim() || line.querySelector("img")) lines++;
      else line.remove();
      line = null;
    };
    // `shells` are the inline elements around a block, such as the link around a heading.
    const walk = (list: Iterable<Node>, shells: Element[]) => {
      for (const node of list) {
        const isBlock = isElement(node) && BLOCK.has(node.localName);
        if (isElement(node) && !isBlock && hasBlock(node)) {
          walk([...node.childNodes], [...shells, node]);
        } else if (isBlock) {
          end();
          if (shells.length && hasBlock(node) && !/^(table|ul|ol|menu|dl)$/.test(node.localName)) {
            note(node);
            walk([...node.childNodes], shells);
          } else if (shells.length && !/^(table|ul|ol|menu|dl|hr|pre)$/.test(node.localName)) {
            // The link around a heading moves into the heading.
            const outer = node.cloneNode(false) as Element;
            outer.append(...shells.reduceRight<Node[]>((inner, shell) => [wrap(shell, inner)], [...node.cloneNode(true).childNodes]));
            block(outer, to);
          } else block(node, to);
          end();
        } else {
          if (!line) {
            line = document.createElement("p");
            to.append(line);
          }
          inline([shells.reduceRight<Node>((inner, shell) => wrap(shell, [inner]), node.cloneNode(true))], line, " ");
        }
      }
    };
    walk([...nodes], []);
    end();
    const added = [...to.childNodes].slice(start) as Element[];
    if (bare && lines === 1 && added.length === 1 && added[0]!.localName === "p") added[0]!.replaceWith(...added[0]!.childNodes);
  };

  const block = (source: Element, to: Element): void => {
    const tag = source.localName;
    if (HEADING.test(tag) || tag === "summary" || tag === "dt" || tag === "caption") {
      const heading = create(HEADING.test(tag) ? tag : "p", source);
      if (HEADING.test(tag)) inline(source.childNodes, heading, " ");
      else inline(source.childNodes, heading.appendChild(document.createElement("strong")), " ");
      if (heading.textContent!.trim() || heading.querySelector("img")) to.append(heading);
    } else if (tag === "p" && !hasBlock(source)) {
      const paragraph = create("p", source);
      inline(source.childNodes, paragraph, " ");
      if (paragraph.textContent!.trim() || paragraph.querySelector("img")) to.append(paragraph);
    } else if (tag === "hr") {
      to.append(create("hr"));
    } else if (tag === "pre") {
      const pre = create("pre", source);
      pre.dir = "ltr";
      inline(source.childNodes, pre, "\n");
      if (pre.textContent!.trim()) to.append(pre);
    } else if (tag === "blockquote") {
      const quote = create("blockquote", source);
      flow(source.childNodes, quote);
      if (quote.hasChildNodes()) to.append(quote);
    } else if (tag === "ul" || tag === "ol" || tag === "menu") {
      list(source, to);
    } else if (tag === "dl") {
      definitions(source, to);
    } else if (tag === "table") {
      table(source, to);
    } else if (tag === "figure") {
      figure(source, to);
    } else {
      // A plain box. It is kept only when it changes the text direction.
      const dir = source.getAttribute("dir");
      if (dir && dir !== (to.closest("[dir]")?.getAttribute("dir") ?? options.dir)) {
        const box = create("div", source);
        to.append(box);
        flow(source.childNodes, box);
        if (!box.hasChildNodes()) box.remove();
      } else {
        note(source);
        flow(source.childNodes, to);
      }
    }
  };

  const list = (source: Element, to: Element): void => {
    const result = create(source.localName === "ol" ? "ol" : "ul", source);
    if (result.localName === "ol") {
      const start = source.getAttribute("start") ?? "";
      if (/^-?\d{1,6}$/.test(start)) result.setAttribute("start", String(Number(start)));
      if (source.hasAttribute("reversed")) result.setAttribute("reversed", "reversed");
    }
    for (const child of source.childNodes) {
      if (!(isElement(child) || child.nodeValue?.trim())) continue;
      const item = isElement(child) ? create("li", child.localName === "li" ? child : undefined) : create("li");
      const value = isElement(child) ? (child.getAttribute("value") ?? "") : "";
      if (result.localName === "ol" && /^-?\d{1,6}$/.test(value)) item.setAttribute("value", String(Number(value)));
      flow(isElement(child) && child.localName === "li" ? child.childNodes : [child], item, true);
      if (item.textContent!.trim() || item.querySelector("img")) result.append(item);
    }
    if (result.hasChildNodes()) to.append(result);
  };

  const definitions = (source: Element, to: Element): void => {
    const parts = [...source.querySelectorAll("dt, dd")].filter((part) => part.parentElement!.closest("dl") === source);
    const result = create("dl", source);
    for (const part of parts) {
      const copy = create(part.localName, part);
      if (part.localName === "dt") inline(part.childNodes, copy, " ");
      else flow(part.childNodes, copy, true);
      result.append(copy);
    }
    if (/^(?:(?:dt )+(?:dd )+)+$/.test(parts.map((part) => `${part.localName} `).join(""))) to.append(result);
    else flow(source.childNodes, to);
  };

  const table = (source: Element, to: Element): void => {
    const own = (element: Element) => element.closest("table") === source;
    const rows = [...source.querySelectorAll("tr")].filter(own).map((row) => ({ row, cells: [...row.children].filter((cell) => /^t[dh]$/.test(cell.localName)) }));
    const width = Math.max(0, ...rows.map(({ cells }) => cells.length));
    const isLayout = source.getAttribute("role") === "presentation" || width < 2 || source.querySelector("table") !== null;
    if (isLayout) {
      note(source);
      for (const { cells } of rows) for (const cell of cells) flow(cell.childNodes, to);
      return;
    }
    const result = create("table", source);
    const caption = [...source.children].find((child) => child.localName === "caption");
    if (caption?.textContent!.trim()) {
      const copy = create("caption", caption);
      inline(caption.childNodes, copy, " ");
      result.append(copy);
    }
    // A first row of header cells repeats on every sheet even if the page did not mark it as a head (OUT-02).
    let heads = rows.findIndex(({ row }) => row.parentElement!.localName !== "thead");
    if (heads === 0 && rows.length > 1 && rows[0]!.cells.every((cell) => cell.localName === "th" && Number(cell.getAttribute("rowspan") ?? 1) === 1)) heads = 1;
    const parts = heads > 0 ? [{ tag: "thead", rows: rows.slice(0, heads) }, { tag: "tbody", rows: rows.slice(heads) }] : [{ tag: "tbody", rows }];
    for (const part of parts) {
      const group = document.createElement(part.tag);
      for (const { row, cells } of part.rows) {
        if (!cells.length) continue;
        const line = create("tr", row);
        for (const cell of cells) {
          const copy = create(cell.localName, cell);
          for (const span of ["colspan", "rowspan"]) {
            const count = Number(cell.getAttribute(span));
            if (Number.isInteger(count) && count > 1 && count <= (span === "colspan" ? 100 : 1000)) copy.setAttribute(span, String(count));
          }
          const scope = cell.getAttribute("scope") ?? "";
          if (cell.localName === "th" && /^(row|col|rowgroup|colgroup)$/.test(scope)) copy.setAttribute("scope", scope);
          flow(cell.childNodes, copy, true);
          line.append(copy);
        }
        group.append(line);
      }
      if (group.hasChildNodes()) result.append(group);
    }
    if (width > 6) result.className = width > 10 ? "widest" : "wide";
    if (result.textContent!.trim() || result.querySelector("img")) to.append(result);
  };

  const figure = (source: Element, to: Element): void => {
    const captions = [...source.querySelectorAll("figcaption")].filter((caption) => caption.closest("figure") === source);
    const result = create("figure", source);
    const copy = source.cloneNode(true) as Element;
    for (const caption of copy.querySelectorAll("figcaption")) if (caption.closest("figure") === copy) caption.remove();
    flow(copy.childNodes, result, true);
    if (!result.hasChildNodes()) return;
    if (captions[0]?.textContent!.trim()) {
      const caption = create("figcaption", captions[0]);
      flow(captions[0].childNodes, caption, true);
      if (caption.hasChildNodes()) result.append(caption);
    }
    to.append(result);
  };

  const body = document.createElement("div");
  body.dir = options.dir;
  flow(from.childNodes, body);
  await placeImages(body, options);
  prune(body);

  // The chapter title is written above the text, so the same words are not shown twice.
  const first = body.querySelector("h1, h2");
  if (first && oneLine(first.textContent!) === options.title && !first.querySelector("img")) {
    const before = document.createRange();
    before.setStart(body, 0);
    before.setEndBefore(first);
    if (before.toString().trim().length < 200) first.remove();
  }
  // The title is the only first-level heading of a chapter.
  const found = [...body.querySelectorAll("h1,h2,h3,h4,h5,h6")];
  const top = Math.min(...found.map((heading) => Number(heading.localName[1])));
  const headings: Heading[] = [];
  for (const heading of found) {
    const level = Math.min(6, Number(heading.localName[1]) - top + 2);
    const copy = document.createElement(`h${level}`);
    for (const { name: key, value } of heading.attributes) copy.setAttribute(key, value);
    copy.append(...heading.childNodes);
    heading.replaceWith(copy);
    for (const [id, element] of anchors) if (element === heading) anchors.set(id, copy);
    const text = oneLine(copy.textContent!);
    if (text) headings.push({ id: name(copy), level, text });
  }

  return {
    body,
    headings,
    anchor(fragment) {
      const element = anchors.get(fragment) ?? anchors.get(decode(fragment));
      return element && body.contains(element) ? name(element) : null;
    },
  };
}

const decode = (text: string) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

/** Returns an address that is valid in EPUB too, or null. */
function linkTarget(href: string | null): string | null {
  const url = href ? URL.parse(href) : null;
  if (!url || !/^(https?|mailto):$/.test(url.protocol)) return null;
  return url.href.replace(/%(?![0-9a-f]{2})/gi, "%25").replace(/[[\]{}|\\^`<>"\s]/g, (sign) => encodeURIComponent(sign));
}

async function placeImages(body: HTMLElement, { images, address }: Options): Promise<void> {
  const elements = [...body.querySelectorAll("img")];
  const next = async () => {
    for (let element = elements.shift(); element; element = elements.shift()) {
      const image = await images.get(element.getAttribute("src")!, address);
      if (!image) {
        element.remove();
        continue;
      }
      element.setAttribute("src", `images/${image.name}`);
      const shown = Number(element.getAttribute("width")) || image.width;
      element.setAttribute("width", String(shown));
      element.setAttribute("height", String(Math.max(1, Math.round((shown * image.height) / image.width))));
    }
  };
  await Promise.all(Array.from({ length: 4 }, next));
}

/** Removes what became empty when images were left out or could not be loaded. */
function prune(body: HTMLElement): void {
  for (const figure of body.querySelectorAll("figure")) {
    if ([...figure.children].every((child) => child.localName === "figcaption") && !figure.querySelector("img")) figure.remove();
  }
  for (;;) {
    const empty = [...body.querySelectorAll("a,p,li,ul,ol,figure,figcaption,blockquote,div,strong,em,span,h1,h2,h3,h4,h5,h6")].filter(
      (element) => !element.textContent!.trim() && !element.querySelector("img,hr,table"),
    );
    if (!empty.length) return;
    for (const element of empty) element.remove();
  }
}
