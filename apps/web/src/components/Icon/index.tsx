import { icons, type IconName } from "./icons.tsx";
import css from "./Icon.module.css";

export type { IconName };

export function Icon({ name, turning = false }: { name: IconName; turning?: boolean }) {
  return (
    <svg className={turning ? `${css.icon} ${css.turning}` : css.icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {icons[name]}
    </svg>
  );
}
