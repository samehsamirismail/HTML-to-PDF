import "server-only";
import type { Readable } from "node:stream";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../env.ts";

const clients = new Map<string, S3Client>();

function client(endpoint: string): S3Client {
  let found = clients.get(endpoint);
  if (!found) {
    const settings = env();
    found = new S3Client({
      endpoint,
      region: settings.STORAGE_REGION,
      forcePathStyle: true,
      credentials: { accessKeyId: settings.STORAGE_KEY_ID, secretAccessKey: settings.STORAGE_SECRET },
      // Not every compatible bucket understands the newer checksum headers.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
      requestHandler: { connectionTimeout: 10_000, requestTimeout: 120_000 },
    });
    clients.set(endpoint, found);
  }
  return found;
}

export async function storeFile(key: string, body: Readable, size: number, contentType: string, signal: AbortSignal): Promise<void> {
  await client(env().STORAGE_ENDPOINT).send(
    new PutObjectCommand({ Bucket: env().STORAGE_BUCKET, Key: key, Body: body, ContentLength: size, ContentType: contentType }),
    { abortSignal: signal },
  );
}

export async function removeFile(key: string): Promise<void> {
  await client(env().STORAGE_ENDPOINT).send(new DeleteObjectCommand({ Bucket: env().STORAGE_BUCKET, Key: key }));
}

const LINK_SECONDS = 60;

/** SEC-05, FIL-05: a link that lasts 60 seconds and always downloads. */
export function downloadLink(key: string, fileName: string): Promise<string> {
  const settings = env();
  const ascii = fileName.replace(/[^\x20-\x7e]|["\\%]/g, "_");
  const encoded = encodeURIComponent(fileName).replace(/['()*]/g, (sign) => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`);
  const command = new GetObjectCommand({
    Bucket: settings.STORAGE_BUCKET,
    Key: key,
    ResponseContentDisposition: `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`,
    ResponseCacheControl: "private, no-store",
  });
  return getSignedUrl(client(settings.STORAGE_PUBLIC_ENDPOINT ?? settings.STORAGE_ENDPOINT), command, { expiresIn: LINK_SECONDS });
}
