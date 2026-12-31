// Makes the sample files on the home page from tests/pages, with the converter itself:
//   node tests/support/make-samples.ts
import { execFileSync } from "node:child_process";
import { mkdtempSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { start } from "./converter.ts";

const target = path.resolve(process.argv[2] ?? "apps/web/public/samples");
const { run, stop } = await start();
for (const [page, name] of [["article.html", "paper-sizes-en"], ["arabic.html", "paper-sizes-ar"]] as const) {
  const { result, pdf, epub } = await run([page], ["pdf", "epub"]);
  if (!pdf || !epub) throw new Error(`${page}: ${JSON.stringify(result)}`);
  writeFileSync(path.join(target, `${name}.pdf`), pdf);
  writeFileSync(path.join(target, `${name}.epub`), epub);
  const prefix = path.join(mkdtempSync(path.join(tmpdir(), "sample-")), "sheet");
  execFileSync("pdftoppm", ["-r", "80", "-f", "1", "-singlefile", "-png", path.join(target, `${name}.pdf`), prefix]);
  renameSync(`${prefix}.png`, path.join(target, `${name}.png`));
}
await stop();
