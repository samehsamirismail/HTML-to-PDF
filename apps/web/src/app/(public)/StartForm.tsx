"use client";
import { normalizeAddress } from "@app/shared";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "@/client/hooks.ts";
import { pending } from "@/client/pending.ts";
import { Button } from "@/components/Button/index.tsx";
import { AddressField } from "@/components/Field/AddressField.tsx";

/** US-01: checks only the form of the address and keeps it for the convert screen. */
export function StartForm({ signedIn }: { signedIn: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const { form, values, field, submit } = useForm({ address: "" }, ({ address }) => {
    if (!address.trim()) return { address: t("fields.addressMissing") };
    const found = normalizeAddress(address);
    return { address: found.ok ? undefined : t(`errors.${found.code}`) };
  });
  const start = () => {
    setBusy(true);
    pending.set("address", values.address.trim());
    router.push(signedIn ? "/convert" : "/sign-up");
  };
  return (
    <form ref={form} noValidate onSubmit={submit(start)}>
      <AddressField
        {...field("address")}
        large
        beside={
          <Button type="submit" large busy={busy}>
            {busy ? t("convert.checking") : t("home.action")}
          </Button>
        }
      />
    </form>
  );
}
