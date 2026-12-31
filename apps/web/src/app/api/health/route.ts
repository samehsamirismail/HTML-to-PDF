import { databaseAnswers } from "@/server/data/health.ts";

/** Answers 200 while the database does, with no details. */
export async function GET(): Promise<Response> {
  const ok = await databaseAnswers();
  return Response.json({ ok }, { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
