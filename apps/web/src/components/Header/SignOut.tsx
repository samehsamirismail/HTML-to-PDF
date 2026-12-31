"use client";
import { useTranslations } from "next-intl";
import { call } from "@/client/api.ts";
import { useAction } from "@/client/hooks.ts";

export function SignOut({ to = "/", className }: { to?: string; className?: string }) {
  const t = useTranslations("nav");
  const { busy, run } = useAction();
  return (
    <button type="button" className={className} aria-disabled={busy || undefined} onClick={() => run(async () => (await call("/api/auth/sign-out", { method: "POST", body: {} }), location.assign(to)))}>
      {t("signOut")}
    </button>
  );
}
