"use client";
import { useTranslations } from "next-intl";
import { Field, type FieldProps } from "./index.tsx";

/** C-05 */
export function AddressField(props: Omit<FieldProps, "label"> & { label?: string }) {
  const t = useTranslations("convert");
  return <Field label={t("address")} placeholder={t("placeholder")} {...props} dir="ltr" type="text" inputMode="url" autoCapitalize="none" autoComplete="url" spellCheck={false} />;
}
