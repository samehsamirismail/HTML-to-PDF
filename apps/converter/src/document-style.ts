import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const FONTS: Record<string, string[]> = {
  "noto-serif": ["400.css", "400-italic.css", "700.css", "700-italic.css"],
  "noto-sans": ["400.css", "600.css"],
  "noto-sans-mono": ["400.css"],
  "noto-naskh-arabic": ["400.css", "700.css"],
  "noto-sans-arabic": ["400.css", "600.css"],
};
const folder = (font: string) => path.dirname(require.resolve(`@fontsource/${font}/package.json`));

/** OUT-10: Noto fonts under the SIL Open Font License. Chromium embeds only the letters a file uses. */
export const fontFaces = Object.entries(FONTS)
  .flatMap(([font, files]) => files.map((file) => readFileSync(path.join(folder(font), file), "utf8").replaceAll("url(./files/", `url(/fonts/${font}/`)))
  .join("\n");

export function fontFile(address: string): Buffer | null {
  const [, font, file] = /^\/fonts\/([a-z-]+)\/([a-z0-9-]+\.woff2?)$/.exec(address) ?? [];
  if (!font || !file || !FONTS[font]) return null;
  return readFileSync(path.join(folder(font), "files", file));
}

export const SERIF = '"Noto Serif", "Noto Naskh Arabic", "Noto Serif CJK SC", "Noto Serif CJK JP", serif';
export const SANS = '"Noto Sans", "Noto Sans Arabic", "Noto Sans CJK SC", "Noto Sans CJK JP", sans-serif';
const MONO = '"Noto Sans Mono", "Noto Naskh Arabic", "Noto Sans Mono CJK SC", monospace';

/** Colors from DESIGN.md: mat for links, ink for text, rule for lines. */
export const cleanStyle = `
* { box-sizing: border-box; }
html { font: 11pt/1.5 ${SERIF}; color: #1f2a26; -webkit-print-color-adjust: exact; }
body { margin: 0; overflow-wrap: anywhere; }
/* Arabic letters look smaller than Latin ones at the same size and need more room between lines. */
[dir=rtl] { font-family: "Noto Naskh Arabic", ${SERIF}; font-size: 12.5pt; line-height: 1.8; }
[dir=rtl] [dir=rtl] { font-size: inherit; }
[dir=ltr] { text-align: left; } [dir=rtl] { text-align: right; }
p, ul, ol, dl, blockquote, pre, table, figure { margin: 0 0 0.8em; }
p { orphans: 2; widows: 2; }
h1, h2, h3, h4, h5, h6 { font-family: ${SANS}; font-weight: 600; line-height: 1.3; margin: 1.5em 0 0.5em; break-after: avoid; break-inside: avoid; text-align: start; }
[dir=rtl] :is(h1, h2, h3, h4, h5, h6) { font-family: "Noto Sans Arabic", ${SANS}; line-height: 1.5; }
h1 { font-size: 20pt; margin-top: 0; } h2 { font-size: 15pt; } h3 { font-size: 12.5pt; } h4, h5, h6 { font-size: 11pt; }
a { color: #17594a; text-decoration-thickness: 0.5pt; text-underline-offset: 2pt; }
ul, ol { padding-inline-start: 1.6em; } li { margin-bottom: 0.25em; } li > ul, li > ol { margin: 0.25em 0 0; }
dt { font-weight: 700; break-after: avoid; } dd { margin: 0 0 0.5em; margin-inline-start: 1.6em; }
blockquote { margin-inline: 1.2em 0; padding-inline-start: 1em; border-inline-start: 1.5pt solid #cbd5d0; }
code, kbd, samp { font-family: ${MONO}; font-size: 0.85em; }
pre { font: 9pt/1.45 ${MONO}; direction: ltr; text-align: left; white-space: pre-wrap; background: #f1f5f3; padding: 8pt 10pt; box-decoration-break: clone; }
pre code { font-size: inherit; }
img { max-width: 100%; max-height: 130mm; height: auto; object-fit: contain; vertical-align: middle; }
p > img:only-child, figure > img { display: block; margin-inline: auto; }
figure { break-inside: avoid; } figure > pre, figure > table { break-inside: auto; }
figcaption { font: 9pt/1.4 ${SANS}; color: #51605a; margin-top: 4pt; }
[dir=rtl] figcaption { font-family: "Noto Sans Arabic", ${SANS}; font-size: 10pt; line-height: 1.6; }
table { width: 100%; border-collapse: collapse; font: 9pt/1.4 ${SANS}; }
[dir=rtl] table { font-family: "Noto Sans Arabic", ${SANS}; line-height: 1.6; }
table.wide { font-size: 7.5pt; } table.widest { font-size: 5.5pt; }
caption { font-weight: 600; text-align: start; padding-bottom: 4pt; break-after: avoid; }
thead { display: table-header-group; } tr { break-inside: avoid; }
th, td { border: 0.5pt solid #cbd5d0; padding: 3pt 5pt; text-align: start; vertical-align: top; }
:is(.wide, .widest) :is(th, td) { padding: 2pt; }
th { background: #f1f5f3; font-weight: 600; } td p, th p { margin-bottom: 0.4em; }
hr { border: 0; border-top: 0.5pt solid #cbd5d0; margin: 1.5em 0; }
`;
