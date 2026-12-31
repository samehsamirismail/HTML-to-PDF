import "server-only";
import type { BetterAuthOptions } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "../db/client.ts";
import * as schema from "../db/schema.ts";
import { sha256 } from "./crypto.ts";

type Row = Record<string, unknown>;
type Condition = { field: string; value: unknown };
type Query = { model: string; where?: Condition[]; data?: Row; update?: Row };
type Method = (query: Query) => Promise<unknown>;

const hashValue = (value: unknown) =>
  Array.isArray(value) ? value.map((item) => sha256(String(item))) : sha256(String(value));

const hashRow = (row?: Row) => (row && typeof row.token === "string" ? { ...row, token: sha256(row.token) } : row);

/**
 * Better Auth stores session tokens as they are. This wrapper hashes them on
 * every write and lookup, so a copy of the database holds no working session
 * (PRD 11.1). The caller gets back the token it already knew.
 */
function hashSessionTokens<T extends object>(adapter: T): T {
  return new Proxy(adapter, {
    get(target, name, receiver) {
      const member = Reflect.get(target, name, receiver);
      if (typeof member !== "function") return member;
      if (name === "transaction") {
        return (run: (inner: object) => unknown) => member.call(target, (inner: object) => run(hashSessionTokens(inner)));
      }
      return async (query: Query, ...rest: unknown[]) => {
        if (query?.model !== "session") return (member as (...all: unknown[]) => unknown).call(target, query, ...rest);
        const known = query.data?.token ?? query.where?.find((item) => item.field === "token")?.value;
        const result = await (member as Method).call(target, {
          ...query,
          ...(query.data && { data: hashRow(query.data) }),
          ...(query.update && { update: hashRow(query.update) }),
          ...(query.where && {
            where: query.where.map((item) => (item.field === "token" ? { ...item, value: hashValue(item.value) } : item)),
          }),
        });
        const isRow = result !== null && typeof result === "object" && !Array.isArray(result);
        return isRow && typeof known === "string" ? { ...(result as Row), token: known } : result;
      };
    },
  });
}

export function authDatabase() {
  const create = drizzleAdapter(db(), { provider: "pg", schema, transaction: true });
  return (options: BetterAuthOptions) => hashSessionTokens(create(options));
}
