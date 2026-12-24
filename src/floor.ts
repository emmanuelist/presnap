import type { MapData } from "./types";

// The map is not artwork: it is every place a player stood in the matches we
// parsed. Cells anyone visited become floor; heavy traffic reads as worn
// lanes. Rendered once to a bitmap and placed in the SVG.

const SIZE = 1400;

export function renderFloor(map: MapData): string {
  const n = map.grid.n;
  const raw = Uint8Array.from(atob(map.grid.data), (c) => c.charCodeAt(0));

  // 1. presence mask, then a morphological close (dilate 2, erode 2): fills
  //    the gaps 1 Hz sampling leaves without fattening the corridors
  const morph = (src: Uint8Array, r: number, dilate: boolean) => {
    const dst = new Uint8Array(n * n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let hit = !dilate;
        for (let dj = -r; dj <= r; dj++)
          for (let di = -r; di <= r; di++) {
            if (di * di + dj * dj > r * r) continue;
            const a = i + di, b = j + dj;
            const v = a >= 0 && b >= 0 && a < n && b < n ? src[b * n + a] : 0;
            if (dilate && v) hit = true;
            if (!dilate && !v) hit = false;
          }
        dst[j * n + i] = hit ? 1 : 0;
      }
    return dst;
  };
  const seen = Uint8Array.from(raw, (v) => (v > 0 ? 1 : 0));
  const closed = morph(morph(seen, 2, true), 2, false);
  const mask = Uint8Array.from(closed, (v) => v * 255);

  const small = (values: (k: number) => number) => {
    const c = new OffscreenCanvas(n, n);
    const ctx = c.getContext("2d")!;
    const img = ctx.createImageData(n, n);
    for (let k = 0; k < n * n; k++) {
      img.data[k * 4] = img.data[k * 4 + 1] = img.data[k * 4 + 2] = 255;
      img.data[k * 4 + 3] = values(k);
    }
    ctx.putImageData(img, 0, 0);
    return c;
  };

  const upscale = (src: OffscreenCanvas, blur: number) => {
    const c = new OffscreenCanvas(SIZE, SIZE);
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.filter = `blur(${blur}px)`;
    ctx.drawImage(src, 0, 0, SIZE, SIZE);
    return ctx.getImageData(0, 0, SIZE, SIZE).data;
  };

  const shape = upscale(small((k) => mask[k]), 3);
  const wear = upscale(small((k) => raw[k]), 3);

  const out = document.createElement("canvas");
  out.width = out.height = SIZE;
  const octx = out.getContext("2d")!;
  const img = octx.createImageData(SIZE, SIZE);
  const T = 120; // threshold on the blurred mask: smooth, rounded walls
  const inside = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < SIZE && y < SIZE && shape[(y * SIZE + x) * 4 + 3] > T;

  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const p = (y * SIZE + x) * 4;
      if (!inside(x, y)) continue;
      const edge = !inside(x - 2, y) || !inside(x + 2, y) || !inside(x, y - 2) || !inside(x, y + 2);
      const w = wear[p + 3] / 255; // 0..1 log traffic
      if (edge) {
        // wall line
        img.data[p] = 120; img.data[p + 1] = 128; img.data[p + 2] = 136; img.data[p + 3] = 255;
      } else {
        // floor: a dark slate that lifts slightly along worn lanes
        const l = 27 + Math.pow(w, 1.6) * 30;
        img.data[p] = l; img.data[p + 1] = l + 3; img.data[p + 2] = l + 6; img.data[p + 3] = 255;
      }
    }
  octx.putImageData(img, 0, 0);
  return out.toDataURL("image/png");
}
