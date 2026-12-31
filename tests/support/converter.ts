import type { ConversionOptions, Finish, Format } from "@app/shared";
import type { Browser } from "playwright";
import { launch, openContext } from "../../apps/converter/src/browser.ts";
import { convert } from "../../apps/converter/src/convert.ts";
import { PageFailure, type Reporter } from "../../apps/converter/src/report.ts";
import { servePages } from "./pages.ts";

export type Site = Awaited<ReturnType<typeof servePages>>;
export type Output = { result: Finish; pdf?: Buffer; epub?: Buffer; steps: string[] };

export async function start(): Promise<{ site: Site; browser: Browser; run: typeof run; stop: () => Promise<void> }> {
  const site = await servePages();
  const browser = await launch(site.proxyUrl);

  async function run(paths: string[], formats: Format[], options: Partial<ConversionOptions> = {}, extra: object = {}): Promise<Output> {
    const context = await openContext(browser);
    const files: Partial<Record<Format, Buffer>> = {};
    const steps: string[] = [];
    const reporter = {
      step: async (step: string) => void (steps.at(-1) !== step && steps.push(step)),
      opened: async () => true,
      upload: async (format: Format, bytes: Uint8Array) => void (files[format] = Buffer.from(bytes)),
    } as unknown as Reporter;
    const job = {
      kind: "convert" as const,
      id: crypto.randomUUID(),
      token: "",
      pageTimeoutSeconds: 60,
      jobTimeoutSeconds: 900,
      maxFileMb: 50,
      formats,
      options: { title: "", layout: "clean" as const, pageSize: "A4" as const, orientation: "portrait" as const, images: true, ...options },
      pages: paths.map((path, position) => ({ address: `http://samples.test/${path}`, position })),
      ...extra,
    };
    try {
      const result = await convert(browser, context, job, reporter, site.proxyUrl).catch((error): Finish => {
        if (error instanceof PageFailure) return { result: "failed", errorCode: error.code, pages: [] };
        throw error;
      });
      return { result, steps, ...files };
    } finally {
      await context.close();
    }
  }
  return {
    site,
    browser,
    run,
    async stop() {
      await browser.close();
      site.close();
    },
  };
}
