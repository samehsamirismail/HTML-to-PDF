const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/g;
const LETTERS = /\p{L}/gu;

/** OUT-09: many Arabic pages set the direction on an inner element or not at all, so the text decides too. */
export function directionOf(text: string, declared: string): "ltr" | "rtl" {
  const letters = text.match(LETTERS)?.length ?? 0;
  if (letters < 40) return declared === "rtl" ? "rtl" : "ltr";
  return (text.match(RTL)?.length ?? 0) / letters > 0.4 ? "rtl" : "ltr";
}

/** A valid language tag, or a guess from the script. */
export function languageOf(declared: string, text: string, dir: "ltr" | "rtl"): string {
  const tag = declared.trim().replaceAll("_", "-");
  if (/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(tag)) {
    try {
      return Intl.getCanonicalLocales(tag)[0]!;
    } catch {
      // Falls through to the guess.
    }
  }
  if (dir === "rtl") return /[\u0590-\u05ff]/.test(text) ? "he" : "ar";
  return "en";
}

export const oneLine = (text: string) => xmlSafe(text).replace(/\s+/g, " ").trim();

/** Drops characters that XML 1.0 cannot hold. */
export const xmlSafe = (text: string) => text.toWellFormed().replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, "");

export const escapeXml = (text: string) =>
  xmlSafe(text).replace(/[&<>"']/g, (sign) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[sign]!);

/** A CSS string in which every character that could end it is written as a code. */
export const cssString = (text: string) => `"${oneLine(text).replace(/[^\p{L}\p{N} .,:/_-]/gu, (sign) => `\\${sign.codePointAt(0)!.toString(16)} `)}"`;

export const shorten = (text: string, most: number) => {
  const letters = Array.from(text);
  return letters.length > most ? `${letters.slice(0, most - 1).join("").trimEnd()}…` : text;
};
