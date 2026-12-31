import type { ConversionOptions, Format } from "@app/shared";
import css from "./Sheet.module.css";

export type SheetProps = {
  title?: string;
  site?: string;
  dir?: "ltr" | "rtl";
  formats: Format[];
  options: Pick<ConversionOptions, "layout" | "pageSize" | "orientation" | "images">;
  several?: boolean;
  /** How many of the 3 groups of lines are drawn. They appear as real steps finish. */
  groups?: number;
  settle?: boolean;
};

/** C-01: a drawing of the file, made from the title, the site and the options only (SEC-07). */
export function Sheet({ title, site, dir = "ltr", formats, options, several, groups = 3, settle }: SheetProps) {
  const pdf = formats.includes("pdf");
  const epub = formats.includes("epub");
  const cover = (
    <div className={`${css.sheet} ${css.cover}`} dir={dir}>
      {title && (
        <div className={`${css.title} foreign`} dir="auto">
          {title}
        </div>
      )}
      {site && <div className={css.site}>{site}</div>}
    </div>
  );
  return (
    <div className={css.stack} data-both={(pdf && epub) || undefined} data-settle={settle || undefined} aria-hidden="true">
      {epub && cover}
      {pdf && (
        <div className={css.pages} data-several={several || undefined} data-orientation={options.orientation}>
          <div className={css.sheet} data-size={options.pageSize.toLowerCase()} data-orientation={options.orientation} dir={dir}>
            {options.layout === "original" && (
              <>
                <div className={css.band} />
                <div className={css.blocks}>
                  <div />
                  <div />
                </div>
              </>
            )}
            {title && (
              <div className={`${css.title} foreign`} dir="auto">
                {title}
              </div>
            )}
            {groups > 0 && <Lines count={4} />}
            {groups > 1 && options.images && <div className={css.picture} />}
            {groups > 1 && <Lines count={4} />}
            {groups > 2 && <Lines count={12} />}
          </div>
        </div>
      )}
    </div>
  );
}

const Lines = ({ count }: { count: number }) => (
  <div className={css.group}>
    {Array.from({ length: count }, (_, index) => (
      <div key={index} className={css.line} />
    ))}
  </div>
);
