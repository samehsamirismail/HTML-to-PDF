import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";
import { Icon, type IconName } from "../Icon/index.tsx";
import css from "./Button.module.css";

type Look = { variant?: "main" | "second" | "quiet" | "danger"; large?: boolean; icon?: IconName };

const classOf = ({ variant = "main", large }: Look) =>
  [css.button, variant !== "main" && css[variant], large && css.large, variant === "main" && "main"].filter(Boolean).join(" ");

type ButtonProps = Look & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "disabled"> & { busy?: boolean; unavailable?: boolean; children: ReactNode };

/** C-03. A busy or unavailable button keeps keyboard focus, which "disabled" would lose. */
export function Button({ variant, large, icon, busy, unavailable, type = "button", onClick, children, ...rest }: ButtonProps) {
  const off = busy || unavailable;
  return (
    <button {...rest} type={type} className={classOf({ variant, large })} aria-disabled={off || undefined} onClick={off ? (event) => event.preventDefault() : onClick}>
      {busy ? <Icon name="loader-circle" turning /> : icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

/** Links do not load ahead of time, so an unused link never costs a request. */
export function ButtonLink({ variant, large, icon, children, ...rest }: Look & ComponentProps<typeof Link>) {
  return (
    <Link prefetch={false} {...rest} className={classOf({ variant, large })}>
      {icon && <Icon name={icon} />}
      {children}
    </Link>
  );
}

/** Only for the uses listed in C-03. The label is the accessible name. */
export function IconButton({ icon, label, danger, unavailable, onClick, ...rest }: { icon: IconName; label: string; danger?: boolean; unavailable?: boolean } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children">) {
  return (
    <button {...rest} type="button" className={`${css.iconButton} ${danger ? css.iconDanger : ""}`} aria-label={label} title={label} aria-disabled={unavailable || undefined} onClick={unavailable ? undefined : onClick}>
      <Icon name={icon} />
    </button>
  );
}
