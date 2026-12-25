import { useLayoutEffect, useRef, useState } from "react";
import type { Box } from "./camera";
import { boxOf } from "./camera";
import { floorMask } from "./slab";
import type { MapData } from "../types";

/** The size of an element, kept up to date. If React swaps the element for a new one (a sibling added before
 *  it, say), the observer moves to the new one: checked after every render, so the size never sticks at 0. */
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const watched = useRef<{ el: T; ro: ResizeObserver } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (watched.current?.el === el) return;
    watched.current?.ro.disconnect();
    watched.current = null;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    watched.current = { el, ro };
    // measured now as well, before the first paint: a phone then never shows the desktop layout for a frame
    setSize({ w: el.clientWidth, h: el.clientHeight });
  });
  // on unmount forget the element too (StrictMode unmounts and remounts once): the next check watches it afresh
  useLayoutEffect(() => () => { watched.current?.ro.disconnect(); watched.current = null; }, []);
  return [ref, size] as const;
}

const boxes = new WeakMap<MapData, Box>();
/** The played area of the map, ignoring stray cells. */
export function floorBox(map: MapData): Box {
  let b = boxes.get(map);
  if (b) return b;
  const { n, keep } = floorMask(map);
  const pts: [number, number][] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (keep[j * n + i]) pts.push([i / n, j / n]);
  const o = boxOf(pts);
  b = { x0: o.x0, y0: o.y0, x1: o.x1 + 1 / n, y1: o.y1 + 1 / n };
  boxes.set(map, b);
  return b;
}

let measureCtx: CanvasRenderingContext2D | null = null;
/** The width of a line of text in a canvas font. */
export function textW(s: string, font: string) {
  measureCtx ??= document.createElement("canvas").getContext("2d");
  measureCtx!.font = font;
  return measureCtx!.measureText(s).width;
}
