// NFR-14: every requirement of the PRD is named in a test or in docs/manual-checks.md.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const COUNTS = { US: 14, AUTH: 12, URL: 5, CNV: 15, MUL: 6, OUT: 11, FIL: 5, ADM: 6, NFR: 14, INT: 8, DAT: 6, SEC: 21 };
const root = path.resolve(import.meta.dirname, "..");
const idsIn = (text: string) => text.match(/\b[A-Z]{2,4}-\d{2}\b/g) ?? [];

const tested = new Set<string>();
for (const file of readdirSync(path.join(root, "tests"), { recursive: true }) as string[]) {
  if (!/\.(test|spec)\.ts$/.test(file)) continue;
  // Names of tests only, so a remark in the code does not count.
  for (const [, title] of readFileSync(path.join(root, "tests", file), "utf8").matchAll(/\b(?:it|test|describe)\(\s*[`"](.*?)[`"],/g)) idsIn(title!).forEach((id) => tested.add(id));
}
const manual = new Set(idsIn(readFileSync(path.join(root, "docs/manual-checks.md"), "utf8")));
const all = Object.entries(COUNTS).flatMap(([group, count]) => Array.from({ length: count }, (_, index) => `${group}-${String(index + 1).padStart(2, "0")}`));
const missing = all.filter((id) => !tested.has(id) && !manual.has(id));
console.log(`${all.length} requirements: ${all.filter((id) => tested.has(id)).length} named in tests, ${all.filter((id) => !tested.has(id) && manual.has(id)).length} by manual check, ${missing.length} missing.`);
if (missing.length) console.error(missing.join(", "));
process.exit(missing.length ? 1 : 0);
