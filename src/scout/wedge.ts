import { WALLS, type Finding, type XY } from "./data";

/**
 * The direction they faced at the favourite spot: a pale wedge wide enough for 80% of the casts, at most 40° each
 * side. Longer for a wall, which runs a long way. `at` projects a map point to the screen.
 */
export function wedgeFor(f: Pick<Finding, "aim" | "spread" | "ability" | "at">, at: (p: XY) => [number, number]) {
  if (!f.aim || f.spread === null) return null;
  const L = WALLS.has(f.ability) ? 0.36 : 0.18;
  const a = Math.atan2(f.aim[1], f.aim[0]);
  const d = (Math.min(f.spread, 40) * Math.PI) / 180;
  const arc = Array.from({ length: 13 }, (_, k) => a - d + (2 * d * k) / 12).map((t) => at([f.at[0] + L * Math.cos(t), f.at[1] + L * Math.sin(t)]));
  const [x, y] = at(f.at);
  return { x, y, R: Math.max(...arc.map(([ax, ay]) => Math.hypot(ax - x, ay - y))), pts: [[x, y], ...arc].map((p) => p.join(",")).join(" ") };
}
