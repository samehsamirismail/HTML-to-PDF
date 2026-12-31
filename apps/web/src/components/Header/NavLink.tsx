"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import css from "./Header.module.css";

export function NavLink({ href, label, exact, children }: { href: string; label?: string; exact?: boolean; children: ReactNode }) {
  const path = usePathname();
  const current = exact ? path === href : path === href || path.startsWith(`${href}/`);
  return (
    <Link prefetch={false} href={href} className={css.link} aria-label={label} aria-current={current ? "page" : undefined}>
      {children}
    </Link>
  );
}
