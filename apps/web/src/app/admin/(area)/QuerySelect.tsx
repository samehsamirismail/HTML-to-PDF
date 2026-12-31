"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SelectField } from "@/components/Field/SelectField.tsx";

/** A filter that lives in the page address. */
export function QuerySelect({ name, label, value, options }: { name: string; label: string; value: string; options: [value: string, label: string][] }) {
  const router = useRouter();
  const path = usePathname();
  const search = useSearchParams();
  const change = (next: string) => {
    const query = new URLSearchParams(search);
    if (next) query.set(name, next);
    else query.delete(name);
    router.replace(query.size ? `${path}?${query}` : path, { scroll: false });
  };
  return <SelectField label={label} value={value} options={options} onValue={change} />;
}
