// SEC-01, SEC-11, SEC-13: what the browser can download holds no secret and no source map.
// Run after "npm run build".
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const folders = ["apps/web/.next/static", "apps/web/public"].map((folder) => path.join(root, folder));
if (!existsSync(folders[0]!)) {
  console.error('No build found. Run "npm run build" first.');
  process.exit(1);
}
const example = readFileSync(path.join(root, ".env.example"), "utf8");
const names = [...example.matchAll(/^(?:# )?([A-Z][A-Z_]+)=/gm)].map((match) => match[1]!).filter((name) => /SECRET|KEY|TOKEN|PASSWORD|_URL$|DSN/.test(name));
// Real values, when a local .env exists.
const values = existsSync(path.join(root, ".env")) ? readFileSync(path.join(root, ".env"), "utf8").split("\n").flatMap((line) => {
  const [name, ...rest] = line.split("=");
  const value = rest.join("=").trim();
  return names.includes(name!) && value.length >= 12 && !value.includes("localhost:") ? [value] : [];
}) : [];

const problems: string[] = [];
let count = 0;
for (const folder of folders) {
  for (const entry of readdirSync(folder, { recursive: true }) as string[]) {
    const file = path.join(folder, entry);
    if (!statSync(file).isFile()) continue;
    count++;
    const shown = path.relative(root, file);
    if (/\.map$|(^|\/)\.|\.(env|pem|key|sql|bak)$/.test(entry)) problems.push(`${shown}: this kind of file must not be public`);
    if (!/\.(js|css|json|html|txt|svg)$/.test(entry)) continue;
    const content = readFileSync(file, "utf8");
    for (const name of names) if (content.includes(name)) problems.push(`${shown}: mentions ${name}`);
    if (values.some((value) => content.includes(value))) problems.push(`${shown}: holds a value from .env`);
    if (/sourceMappingURL=/.test(content)) problems.push(`${shown}: points to a source map`);
  }
}
console.log(problems.length ? problems.join("\n") : `${count} public files checked, no secrets and no source maps.`);
process.exit(problems.length ? 1 : 0);
