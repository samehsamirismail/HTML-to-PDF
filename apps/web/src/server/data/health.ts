import "server-only";
import { sql } from "drizzle-orm";
import { db } from "../db/client.ts";

export const databaseAnswers = () =>
  db()
    .execute(sql`select 1`)
    .then(() => true, () => false);
