import { total } from "./tape";
import type { Drill, Site } from "./types";

const SITES: Site[] = ["A", "B"];

export function SplitBar({ counts, mark }: { counts: Drill["evidence"]["baseRate"]["counts"]; mark?: Site }) {
  const n = total(counts);
  return (
    <div className="split" role="img" aria-label={SITES.map((s) => `${s} ${counts[s] ?? 0}`).join(", ") + ` of ${n}`}>
      {SITES.map((s) => {
        const v = counts[s] ?? 0;
        return (
          <div key={s} className={`split-seg site-${s}${mark === s ? " is-mark" : ""}`} style={{ flexGrow: v || 0.0001 }}>
            <span>
              {s} <b className="num">{v}</b>
            </span>
          </div>
        );
      })}
    </div>
  );
}
