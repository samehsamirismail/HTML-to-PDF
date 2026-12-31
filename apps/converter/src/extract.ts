import { pageKey } from "@app/shared";
import { Readability } from "@mozilla/readability";
import createDOMPurify from "dompurify";
import { JSDOM } from "jsdom";
import type { Captured } from "./capture.ts";
import type { ImageStore } from "./images.ts";
import { rebuild } from "./rebuild.ts";
import { oneLine } from "./text.ts";

export type Heading = { id: string; level: number; text: string };

/** One page of the job, cleaned. `body` holds only elements and attributes that rebuild.ts created. */
export type Chapter = {
  /** "c1", "c2" and so on. */
  id: string;
  title: string;
  address: string;
  /** Every address that leads to this chapter. */
  keys: string[];
  lang: string;
  dir: "ltr" | "rtl";
  body: HTMLElement;
  headings: Heading[];
  /** Finds the element for a fragment on the original page and gives it an id. */
  anchor: (fragment: string) => string | null;
  wholePage: boolean;
};

const TAGS =
  "a abbr article aside b bdi bdo big blockquote br caption center cite code col colgroup dd del details dfn div dl dt em figcaption figure footer h1 h2 h3 h4 h5 h6 header hr i img ins kbd li main mark menu nav ol p pre q rp rt ruby s samp section small span strike strong sub summary sup table tbody td tfoot th thead time tr tt u ul var wbr".split(" ");
const ATTRIBUTES = ["id", "href", "src", "alt", "lang", "dir", "colspan", "rowspan", "scope", "start", "reversed", "value", "width", "role"];

type Source = { address: string; finalAddress: string; number: number; images: ImageStore };

/** Finds the main content of a page and turns it into a chapter. Null means there is nothing to read. */
export async function toChapter(captured: Captured, source: Source): Promise<Chapter | null> {
  // Scripts stay off, which is the default. Nothing is loaded either.
  const dom = new JSDOM(captured.html, { url: source.finalAddress });
  const { document } = dom.window;
  const bodyText = oneLine(document.body.textContent ?? "").length;
  const whole = document.body.innerHTML;
  const article = new Readability(document).parse();
  const articleText = article ? oneLine(article.textContent ?? "").length : 0;
  // CNV-06. A short result next to much more text means the main content was missed.
  const wholePage = !article?.content || (articleText < 500 && bodyText > articleText * 3);

  const purify = createDOMPurify(dom.window as unknown as Parameters<typeof createDOMPurify>[0]);
  const clean = purify.sanitize(wholePage ? whole : article!.content!, {
    ALLOWED_TAGS: TAGS,
    ALLOWED_ATTR: ATTRIBUTES,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|data:image\/)/i,
    SANITIZE_DOM: false, // Page ids never reach a file: rebuild.ts gives out its own.
    RETURN_DOM: true,
  }) as unknown as HTMLElement;

  const title = captured.title || new URL(source.finalAddress).hostname;
  const id = `c${source.number}`;
  const { body, anchor, headings } = await rebuild(clean, { id, title, dir: captured.dir, lang: captured.lang, address: source.finalAddress, images: source.images });
  if (oneLine(body.textContent ?? "").length < 20 && !body.querySelector("img")) return null;
  return {
    id,
    title,
    address: source.finalAddress,
    keys: [pageKey(source.finalAddress), pageKey(source.address)],
    lang: captured.lang,
    dir: captured.dir,
    body,
    headings,
    anchor,
    wholePage,
  };
}
