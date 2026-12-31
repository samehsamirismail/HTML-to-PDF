"use client";
import { useEffect, useRef, type ReactNode } from "react";

let visited = false;

/** The one h1 of a screen. It takes focus after a move between screens (DESIGN.md 7.3), but not on the first load. */
export function PageHeading({ children, focusOn }: { children: ReactNode; focusOn?: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const seen = useRef<string | undefined>(focusOn);
  useEffect(() => {
    if (visited) heading.current?.focus();
    visited = true;
  }, []);
  // A result that arrives while the page is open moves focus too (S-06).
  useEffect(() => {
    if (seen.current !== focusOn) heading.current?.focus();
    seen.current = focusOn;
  }, [focusOn]);
  return (
    <h1 ref={heading} tabIndex={-1}>
      {children}
    </h1>
  );
}
