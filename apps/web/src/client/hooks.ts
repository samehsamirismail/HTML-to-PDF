"use client";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { formatMoment } from "@/components/LocalDate/index.tsx";
import { Failure } from "./api.ts";

/** The text for a failure, from PRD 12.2 and DESIGN.md section 8. */
export function useFailureText(): (failure: Failure) => string {
  const t = useTranslations("errors");
  return useCallback(
    (failure) => {
      const time = failure.retryAt ? formatMoment(failure.retryAt) : "";
      switch (failure.code) {
        case "CODE_WRONG":
          return failure.attemptsLeft === undefined ? t("CODE_WRONG_PLAIN") : t("CODE_WRONG", { left: failure.attemptsLeft });
        case "CODE_LOCKED":
        case "RATE_LIMITED":
          return time ? t(failure.code, { time }) : t("GENERAL");
        case "LIMIT_REACHED":
          return t("LIMIT_REACHED", { time });
        case "INVALID_REQUEST":
        case "VERIFICATION_REQUIRED":
        case "BAD_ORIGIN":
        case "NOT_FOUND":
        case "TOO_LARGE":
        case "VALIDATION_FAILED":
        case "SERVICE_UNAVAILABLE":
          return t("GENERAL");
        case "INTERNAL_ERROR":
          return t("GENERAL");
        default:
          return t(failure.code);
      }
    },
    [t],
  );
}

/** Runs one action at a time and keeps its failure. `handled` returns true for a failure it shows itself. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const running = useRef(false);
  const run = useCallback(async (work: () => Promise<unknown>, handled?: (failure: Failure) => boolean) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setFailure(null);
    try {
      await work();
    } catch (error) {
      if (!(error instanceof Failure)) console.error(error);
      const failed = error instanceof Failure ? error : new Failure("INTERNAL_ERROR");
      if (!handled?.(failed)) setFailure(failed);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);
  return { busy, failure, run, clear: useCallback(() => setFailure(null), []) };
}

type Errors<K extends string> = Partial<Record<K, string>>;

/**
 * DESIGN.md section 8: a field is checked when the user leaves it after typing, and all are
 * checked on submit. The first field with an error gets focus.
 */
export function useForm<K extends string>(initial: Record<K, string>, check: (values: Record<K, string>) => Errors<K>) {
  const [values, setValues] = useState(initial);
  const [shown, setShown] = useState<Partial<Record<K, boolean>>>({});
  const [fromServer, setFromServer] = useState<Errors<K>>({});
  const [focusRound, setFocusRound] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const found = check(values);

  useEffect(() => {
    if (focusRound) form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [focusRound]);

  const field = (name: K) => ({
    value: values[name],
    error: fromServer[name] ?? (shown[name] ? found[name] : undefined),
    onValue: (value: string) => {
      setValues((old) => ({ ...old, [name]: value }));
      setFromServer((old) => ({ ...old, [name]: undefined }));
    },
    onBlur: () => {
      if (values[name]) setShown((old) => ({ ...old, [name]: true }));
    },
  });
  const submit = (work: () => void) => (event: FormEvent) => {
    event.preventDefault();
    setShown(Object.fromEntries(Object.keys(values).map((name) => [name, true])) as Record<K, boolean>);
    if (Object.values(found).some(Boolean)) setFocusRound((round) => round + 1);
    else work();
  };
  /** Puts the server's answer next to the fields. False when it says nothing about them. */
  const showServerErrors = (errors: Errors<K>): boolean => {
    if (!Object.values(errors).some(Boolean)) return false;
    setFromServer(errors);
    setFocusRound((round) => round + 1);
    return true;
  };
  const reset = () => {
    setValues(initial);
    setShown({});
    setFromServer({});
  };
  return { form, values, field, submit, showServerErrors, setValues, reset };
}
