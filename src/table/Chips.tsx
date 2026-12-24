import { useRef } from "react";
import type { ChipIn } from "./stacks";

export type PlacedStack = { key: string; x: number; y: number; chips: ChipIn[] };

/** Chips drop this far apart when many land at once (brief: about 0.1 s). */
export const CHIP_STAGGER_MS = 100;

/**
 * Stacks of chips on the table, in screen space. A chip is a short cylinder seen at the
 * table's tilt (`c` = cos tilt squashes its top into an ellipse). A stack of two or more
 * carries its count beside the top chip.
 */
export function ChipStacks({ stacks, r, th, c, stagger, count = true, stepMs = CHIP_STAGGER_MS }: {
  stacks: PlacedStack[]; r: number; th: number; c: number; stagger: boolean; count?: boolean;
  /** time between drops when many land at once */
  stepMs?: number;
}) {
  const sorted = [...stacks].sort((a, b) => a.y - b.y);
  const body = (q: PlacedStack) => ({ x0: q.x - r, x1: q.x + r, y0: q.y - q.chips.length * th - r * c, y1: q.y + r * c });
  return (
    <g className="tb-chips">
      {sorted.map((s) => (
        <g key={s.key} className="tb-stack">
          <ellipse cx={s.x + r * 0.2} cy={s.y + r * 0.25} rx={r * 1.12} ry={r * 1.12 * c} className="tb-chip-shadow" />
          {s.chips.map((ch, i) => <Chip key={ch.key} x={s.x} y={s.y - i * th} r={r} th={th} c={c} real={ch.real} delay={stagger ? ch.order * stepMs : 0} />)}
        </g>
      ))}
      {/* counts go on top of every stack, on the side that no other stack covers */}
      {count && sorted.filter((s) => s.chips.length > 1).map((s) => {
        const y = s.y - s.chips.length * th, w = 2 * r; // a count of one or two digits is about a chip wide
        const clear = (x0: number, x1: number) => sorted.every((o) => {
          if (o === s) return true;
          const b = body(o);
          return x1 < b.x0 || x0 > b.x1 || y + r < b.y0 || y - r > b.y1;
        });
        const left = !clear(s.x + r + 2, s.x + r + 4 + w) && clear(s.x - r - 4 - w, s.x - r - 2);
        return (
          <text key={s.key} className="tb-chip-n" x={left ? s.x - r - 4 : s.x + r + 4} y={y} textAnchor={left ? "end" : "start"}>{s.chips.length}</text>
        );
      })}
    </g>
  );
}

function Chip({ x, y, r, th, c, real, delay }: { x: number; y: number; r: number; th: number; c: number; real: boolean; delay: number }) {
  // the delay is fixed when the chip lands, so a chip already on the table never drops again
  const d = useRef(delay).current;
  return (
    <g className={`tb-chip${real ? " is-real" : ""}`} style={d ? { animationDelay: `${d}ms` } : undefined}>
      <path className="tb-chip-side" d={`M${x - r},${y - th} v${th} a${r},${r * c} 0 0 0 ${2 * r},0 v${-th}`} />
      <path className="tb-chip-line" d={`M${x - r},${y} a${r},${r * c} 0 0 0 ${2 * r},0`} />
      <ellipse className="tb-chip-top" cx={x} cy={y - th} rx={r} ry={r * c} />
    </g>
  );
}
