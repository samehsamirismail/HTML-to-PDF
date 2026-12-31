import type { z } from "zod";
import { AppError } from "./errors.ts";

/** SEC-06: turns a failed check into field names and short reasons, never the values. */
export function check<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const fields = Object.fromEntries(
    result.error.issues.map((issue) => {
      const reason = { too_big: "TOO_LONG", too_small: "TOO_SHORT", unrecognized_keys: "UNKNOWN" }[issue.code as string];
      return [issue.path.join(".") || "form", reason ?? "INVALID"];
    }),
  );
  throw new AppError("VALIDATION_FAILED", { fields });
}
