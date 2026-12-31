import "server-only";
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import { env } from "../env.ts";

export const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

export const randomToken = () => randomBytes(32).toString("base64url");

/** Keyed hash for one-time codes and for contact details used as lookup keys. */
export const keyedHash = (...parts: string[]) =>
  createHmac("sha256", env().CODE_HASH_KEY).update(JSON.stringify(parts)).digest("hex");

export const newCode = () => randomInt(0, 1_000_000).toString().padStart(6, "0");

export function sameText(a: string, b: string): boolean {
  return timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));
}

/** SEC-15: Argon2id is this library's default algorithm. */
export const hashPassword = (password: string) =>
  hash(password, { memoryCost: 19456, timeCost: 2, parallelism: 1 });

export const verifyPassword = (stored: string, password: string) => verify(stored, password).catch(() => false);

/** A short value the browser carries for us and cannot change. */
export function seal(value: string): string {
  return `${Buffer.from(value).toString("base64url")}.${keyedHash("seal", value)}`;
}

export function unseal(sealed: string | undefined): string | null {
  const [encoded, mark] = (sealed ?? "").split(".");
  if (!encoded || !mark) return null;
  const value = Buffer.from(encoded, "base64url").toString();
  return sameText(mark, keyedHash("seal", value)) ? value : null;
}
