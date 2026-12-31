import "server-only";
import { isBlockedHost, normalizeAddress, type CheckResult, type PageError } from "@app/shared";
import * as data from "../data/checks.ts";
import { env } from "../env.ts";
import { AppError } from "../errors.ts";
import { HOUR, takeToken } from "./limits.ts";

/** URL-01, URL-02, URL-05. */
export async function acceptAddress(input: string): Promise<{ url: string; host: string }> {
  const address = normalizeAddress(input);
  if (!address.ok) throw new AppError(address.code);
  if (address.host === new URL(env().APP_ORIGIN).hostname) throw new AppError("ADDRESS_NOT_ALLOWED");
  if (isBlockedHost(address.host, await data.blockedDomains())) throw new AppError("ADDRESS_NOT_ALLOWED");
  return address;
}

export async function startCheck(userId: string, input: string): Promise<{ id: string }> {
  const { url } = await acceptAddress(input);
  await takeToken(`check:user:${userId}`, env().RATE_CHECKS_PER_HOUR, HOUR);
  return { id: await data.createCheck(userId, url) };
}

export type CheckView =
  | { id: string; status: "waiting" }
  | { id: string; status: "failed"; errorCode: PageError }
  | { id: string; status: "completed"; address: string; result: CheckResult };

export async function getCheck(userId: string, id: string): Promise<CheckView> {
  const row = await data.findCheck(userId, id);
  if (!row) throw new AppError("NOT_FOUND");
  if (row.status === "failed") return { id, status: "failed", errorCode: row.errorCode ?? "INTERNAL_ERROR" };
  if (row.status === "completed" && row.result) return { id, status: "completed", address: row.address, result: row.result };
  return { id, status: "waiting" };
}
