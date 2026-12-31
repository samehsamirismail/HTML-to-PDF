import { expect, it } from "vitest";
import { db } from "@/server/db/client.ts";
import { conversion } from "@/server/db/schema.ts";
import { runMaintenance } from "@/server/jobs/maintenance.ts";
import { eq } from "drizzle-orm";
import { signedUp } from "../support/api.ts";
import { converted } from "../support/jobs.ts";

const alerts = async () => {
  const found = await (await fetch(`http://localhost:8025/api/v1/search?query=${encodeURIComponent(`to:"${process.env.OWNER_ALERT_EMAIL}" subject:"Conversions are failing"`)}`)).json();
  return (found as { messages_count: number }).messages_count;
};

it("NFR-11 emails the owner once when under 80% of 20 conversions succeed in an hour", async () => {
  await db().delete(conversion);
  const [row] = await db().select().from(conversion).where(eq(conversion.id, await converted(await signedUp())));
  const copies = (status: "completed" | "failed", count: number) =>
    Array.from({ length: count }, () => ({ ...row!, id: crypto.randomUUID(), status, idempotencyKey: crypto.randomUUID(), finishedAt: new Date() }));
  const before = await alerts();
  await db().insert(conversion).values([...copies("completed", 14), ...copies("failed", 4)]);
  await runMaintenance(); // 15 of 19: too few to judge.
  expect(await alerts()).toBe(before);
  await db().insert(conversion).values(copies("failed", 1));
  await runMaintenance(); // 15 of 20 is 75%.
  await runMaintenance();
  expect(await alerts()).toBe(before + 1);
});
