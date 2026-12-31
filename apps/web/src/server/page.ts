import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { methodsOf, readViewer, type Viewer } from "./auth/guards.ts";
import { AppError } from "./errors.ts";
import { clientIp, limitRequests } from "./services/limits.ts";

/** Who opened this page. The header and the page share one lookup. */
export const viewerOfPage = cache(async (): Promise<Viewer | null> => {
  const given = await headers();
  const viewer = await readViewer(given);
  await limitRequests(viewer ? `user:${viewer.user.id}` : `ip:${clientIp(given)}`);
  return viewer;
});

const signInFor = (path: string) => `/sign-in?next=${encodeURIComponent(path)}`;

/** For screens of a signed-in user. The same check runs again in every API route. */
export async function userPage(path: string): Promise<Viewer> {
  const viewer = await viewerOfPage();
  if (!viewer) redirect(signInFor(path));
  if (viewer.user.role === "admin") redirect("/admin");
  if ((await methodsOf(viewer.user)).length === 0) redirect(signInFor(path));
  return viewer;
}

/** SEC-03: visitors get the admin sign-in, and users the same answer as for a page that does not exist. */
export async function adminPage(): Promise<Viewer> {
  const viewer = await viewerOfPage();
  if (!viewer) redirect("/admin/sign-in");
  if (viewer.user.role !== "admin" || !viewer.user.twoFactorEnabled) notFound();
  return viewer;
}

/** Turns a missing record into the "not found" screen. */
export async function orNotFound<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
}

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;
export const one = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? value[0] : value) || undefined;
