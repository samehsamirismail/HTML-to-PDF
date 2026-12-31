import type { BrowserContext } from "playwright";
import sharp from "sharp";

export type StoredImage = { name: string; type: "image/jpeg" | "image/png"; bytes: Buffer; width: number; height: number };

const MAX_IMAGES = 600;
const MAX_SOURCE_BYTES = 25 * 1024 * 1024;
const MAX_SIDE = 1600;

/** Images of one job. Every image is decoded and written again, so no original bytes reach a file. */
export class ImageStore {
  readonly all: StoredImage[] = [];
  skipped = 0;
  readonly enabled: boolean;
  #context: BrowserContext;
  #known = new Map<string, Promise<StoredImage | null>>();

  constructor(context: BrowserContext, enabled: boolean) {
    this.#context = context;
    this.enabled = enabled;
  }

  /** Null means the image could not be used. */
  get(source: string, referer: string): Promise<StoredImage | null> {
    let found = this.#known.get(source);
    if (!found) {
      found = this.#known.size >= MAX_IMAGES ? Promise.resolve(null) : this.#load(source, referer);
      this.#known.set(source, found);
      void found.then((image) => image || this.skipped++);
    }
    return found;
  }

  async #load(source: string, referer: string): Promise<StoredImage | null> {
    try {
      const input = source.startsWith("data:") ? decodeDataUrl(source) : await this.#fetch(source, referer);
      const image = sharp(input, { limitInputPixels: 60_000_000, density: 144 }).rotate();
      const { hasAlpha, format } = await sharp(input).metadata();
      image.resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true });
      const png = hasAlpha || format === "png" || format === "gif" || format === "svg";
      const { data, info } = await (png ? image.png({ palette: true, quality: 90 }) : image.jpeg({ quality: 82, mozjpeg: true })).toBuffer({ resolveWithObject: true });
      const stored: StoredImage = {
        name: `image-${this.all.length + 1}.${png ? "png" : "jpg"}`,
        type: png ? "image/png" : "image/jpeg",
        bytes: data,
        width: info.width,
        height: info.height,
      };
      this.all.push(stored);
      return stored;
    } catch {
      return null;
    }
  }

  /** Goes through the browser context, so the network filter applies here too (SEC-18). */
  async #fetch(source: string, referer: string): Promise<Buffer> {
    const response = await this.#context.request.get(source, { headers: { referer }, timeout: 15_000, maxRedirects: 5 });
    try {
      if (!response.ok() || Number(response.headers()["content-length"] ?? 0) > MAX_SOURCE_BYTES) throw new Error("Not usable");
      const body = await response.body();
      if (body.byteLength > MAX_SOURCE_BYTES) throw new Error("Too large");
      return body;
    } finally {
      await response.dispose();
    }
  }
}

function decodeDataUrl(source: string): Buffer {
  const [, base64, data] = /^data:image\/[\w.+-]+(?:;[\w=-]+)*?(;base64)?,(.*)$/is.exec(source) ?? [];
  if (data === undefined) throw new Error("Not an image");
  return base64 ? Buffer.from(data, "base64") : Buffer.from(decodeURIComponent(data));
}
