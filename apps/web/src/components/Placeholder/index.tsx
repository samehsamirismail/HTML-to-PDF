import css from "./Placeholder.module.css";

/** C-19: shown only when loading takes longer than 300 ms. */
export function Placeholder({ rows = 3, label }: { rows?: number; label?: string }) {
  return (
    <div className={css.region} aria-busy="true">
      {label && <p>{label}</p>}
      <div aria-hidden="true">
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className={css.block} />
        ))}
      </div>
    </div>
  );
}
