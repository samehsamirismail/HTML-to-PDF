"use client";
import type { Format, Step } from "@app/shared";
import { useTranslations } from "next-intl";
import { Icon } from "../Icon/index.tsx";
import css from "./StepList.module.css";

type Props = { waiting: boolean; ahead: number; step: Step | null; done: number; total: number; formats: Format[] };

/** C-14: only the steps this conversion needs. */
export function StepList({ waiting, ahead, step, done, total, formats }: Props) {
  const t = useTranslations("job");
  const steps: { key: "waiting" | Step; label: string }[] = [
    { key: "waiting", label: t("waiting") },
    { key: "opening", label: total > 1 ? t("openingMany", { done, total }) : t("openingOne") },
    ...(formats.includes("pdf") ? [{ key: "building_pdf" as const, label: t("buildingPdf") }] : []),
    ...(formats.includes("epub") ? [{ key: "building_epub" as const, label: t("buildingEpub") }] : []),
  ];
  const current = waiting ? 0 : steps.findIndex((item) => item.key === (step ?? "opening"));
  // Speech follows each new step, and every fifth page.
  const spoken = steps[current]?.key === "opening" && total > 1 ? t("openingMany", { done: Math.floor(done / 5) * 5, total }) : steps[current]?.label;
  return (
    <>
      <ol className={css.steps} aria-label={t("steps")}>
        {steps.map((item, index) => (
          <li key={item.key} data-state={index < current ? "done" : index === current ? "current" : "later"} aria-current={index === current ? "step" : undefined}>
            {index < current ? <Icon name="check" /> : index === current && !waiting ? <Turning /> : <Icon name="clock" />}
            <div>
              {item.label}
              {item.key === "waiting" && waiting && ahead > 0 && <div className={css.more}>{t("ahead", { count: ahead })}</div>}
              {item.key === "opening" && index === current && total > 1 && <progress className={css.bar} value={done} max={total} aria-label={item.label} />}
            </div>
          </li>
        ))}
      </ol>
      <div role="status" className="visually-hidden">
        {spoken}
      </div>
    </>
  );
}

/** With reduced motion, the still clock takes the place of the turning icon. */
const Turning = () => (
  <>
    <span className={css.moving}>
      <Icon name="loader-circle" turning />
    </span>
    <span className={css.still}>
      <Icon name="clock" />
    </span>
  </>
);
