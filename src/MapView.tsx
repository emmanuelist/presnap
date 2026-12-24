import { memo, useMemo } from "react";
import { renderFloor } from "./floor";
import { deathTime, positionAt, trailUntil } from "./tape";
import type { Drill, MapData, XY } from "./types";

const S = 1000; // SVG units per map side
const px = (p: XY) => [p[0] * S, p[1] * S] as const;

interface Props {
  map: MapData;
  drill: Drill;
  t: number;
  frozen: boolean;
  revealSite: boolean;
  ghosts: boolean;
  label: string;
  /** seconds of trail to draw; Infinity draws the whole path */
  trail: number;
}

const Floor = memo(function Floor({ map }: { map: MapData }) {
  const href = useMemo(() => renderFloor(map), [map]);
  return <image href={href} x={0} y={0} width={S} height={S} />;
});

const Labels = memo(function Labels({ map }: { map: MapData }) {
  return (
    <g className="callouts" aria-hidden="true">
      {map.callouts
        .filter((c) => !c.super.endsWith("Side"))
        .map((c) => {
          const [x, y] = px(c.at);
          return (
            <text key={c.super + c.region} x={x} y={y}>
              {c.super === "Mid" ? c.region : `${c.super} ${c.region}`}
            </text>
          );
        })}
    </g>
  );
});

/** The played area: floor cells plus every point of this round, padded. */
function useViewBox(map: MapData, drill: Drill) {
  return useMemo(() => {
    const n = map.grid.n;
    const raw = atob(map.grid.data);
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
    const add = (x: number, y: number) => {
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    };
    const on = (i: number, j: number) => i >= 0 && j >= 0 && i < n && j < n && raw.charCodeAt(j * n + i) > 0;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        if (!on(i, j)) continue;
        let nb = 0; // ignore stray cells: they would stretch the box
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if ((di || dj) && on(i + di, j + dj)) nb++;
        if (nb >= 3) add(i / n, j / n);
      }
    for (const tr of Object.values(drill.tracks)) for (const [, x, y] of tr) add(x, y);
    const pad = 0.035;
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad);
    x1 = Math.min(1, x1 + pad + 1 / n); y1 = Math.min(1, y1 + pad + 1 / n);
    return { x: x0 * S, y: y0 * S, w: (x1 - x0) * S, h: (y1 - y0) * S };
  }, [map, drill]);
}

export function MapView({ map, drill, t, frozen, revealSite, ghosts, label, trail }: Props) {
  const vb = useViewBox(map, drill);
  const plantSite = drill.plant.site;
  const deaths = useMemo(
    () => Object.fromEntries(drill.players.map((p) => [p.id, deathTime(drill.kills, p.id)])),
    [drill],
  );
  const attackers = drill.players.filter((p) => p.side === "attack");
  const defenders = drill.players.filter((p) => p.side === "defend");
  const planted = t >= drill.plant.t;

  return (
    <svg
      className={`map${frozen ? " is-frozen" : ""}`}
      viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
      style={{ aspectRatio: `${vb.w} / ${vb.h}` }}
      role="img"
      aria-label={label}
      preserveAspectRatio="xMidYMid meet"
    >
      <Floor map={map} />

      {map.sites.map((s) => {
        const [x, y] = px(s.at);
        const hit = revealSite && s.super === plantSite;
        return (
          <g key={s.super} className={`site${hit ? " is-hit" : ""}`} aria-hidden="true">
            <circle cx={x} cy={y} r={78} />
            <text x={x} y={y}>{s.super}</text>
          </g>
        );
      })}
      <Labels map={map} />

      {ghosts && (
        <g className="ghosts" aria-hidden="true">
          {drill.evidence.lookalikes.flatMap((r, i) =>
            r.positions.map((p, j) => {
              const [x, y] = px(p);
              return <circle key={`${i}-${j}`} cx={x} cy={y} r={7} className={`ghost site-${r.site}`} />;
            }),
          )}
        </g>
      )}

      {/* utility: a brief ring where each ability was cast */}
      <g className="util" aria-hidden="true">
        {drill.abilities
          .filter((a) => a.t <= t && t - a.t < 1.6)
          .map((a, i) => {
            const side = drill.players.find((p) => p.id === a.player)?.side;
            const [x, y] = px(a.at);
            const f = (t - a.t) / 1.6;
            return <circle key={i} cx={x} cy={y} r={10 + f * 22} className={`cast ${side}`} opacity={1 - f} />;
          })}
      </g>

      {/* trails: attackers only, the read lives in their paths */}
      <g className="trails" aria-hidden="true">
        {attackers.map((p) => {
          const dead = deaths[p.id];
          const until = dead != null && dead < t ? dead : t;
          const from = until - trail;
          const pts = trailUntil((drill.tracks[p.id] ?? []).filter((s) => s[0] >= from), until);
          return <polyline key={p.id} points={pts.map((q) => px(q).join(",")).join(" ")} />;
        })}
      </g>

      {drill.kills
        .filter((k) => k.t <= t && k.at)
        .map((k, i) => {
          const [x, y] = px(k.at!);
          const side = drill.players.find((p) => p.id === k.victim)?.side;
          return (
            <g key={i} className={`death ${side}`} transform={`translate(${x} ${y})`} aria-hidden="true">
              <path d="M-7 -7 L7 7 M7 -7 L-7 7" />
            </g>
          );
        })}

      {planted && (
        <g className="spike" transform={`translate(${px(drill.plant.at).join(" ")})`} aria-hidden="true">
          <rect x={-9} y={-9} width={18} height={18} transform="rotate(45)" />
        </g>
      )}

      {placeLabels(
        [...defenders, ...attackers].flatMap((p) => {
          const dead = deaths[p.id];
          if (dead != null && dead <= t) return [];
          const at = positionAt(drill.tracks[p.id] ?? [], t);
          return at ? [{ p, x: px(at)[0], y: px(at)[1] }] : [];
        }),
      ).map(({ p, x, y, ly }) => (
        <g key={p.id} className={`player ${p.side}`} transform={`translate(${x} ${y})`} aria-hidden="true">
          {ly !== -12 && <line x1={6} y1={-6} x2={14} y2={ly + 4} className="leader" />}
          <circle r={p.side === "attack" ? 12 : 10} />
          <text x={16} y={ly}>{p.name}</text>
        </g>
      ))}
    </svg>
  );
}

/** Greedy label de-overlap: when names would collide, push the later one down. */
function placeLabels<T extends { p: { name: string; side: string }; x: number; y: number }>(items: T[]) {
  const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
  const order = [...items].sort((a, b) => (a.p.side === b.p.side ? a.y - b.y : a.p.side === "attack" ? -1 : 1));
  const out = new Map<T, number>();
  for (const it of order) {
    const w = it.p.name.length * 10 + 6;
    let ly = -12;
    for (let tries = 0; tries < 6; tries++) {
      const box = { x0: it.x + 16, x1: it.x + 16 + w, y0: it.y + ly - 16, y1: it.y + ly + 4 };
      if (!placed.some((b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0)) {
        placed.push(box);
        break;
      }
      ly += 21;
    }
    out.set(it, ly);
  }
  return items.map((it) => ({ ...it, ly: out.get(it) ?? -12 }));
}
