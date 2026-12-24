import { useEffect, useRef } from "react";
import type { MapData } from "../types";
import type { Cam } from "./camera";
import { zoneCanvas } from "./zones";

const PX = 1000;
const images = new Map<string, Promise<HTMLImageElement>>();
const load = (src: string) => {
  if (!images.has(src)) images.set(src, new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.src = src; }));
  return images.get(src)!;
};

/**
 * The slab with the light on it: the `lit` sides stay bright and everything else steps
 * back (`half` steps back half as far). Sits inside the tilted .tb-floor.
 */
export function LitFloor({ map, slab, cam, lit, dark = 0.55, half }: {
  map: MapData; slab: string; cam: Cam; lit: string[]; dark?: number; half?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = lit.join();
  useEffect(() => {
    let live = true;
    load(slab).then((im) => {
      const c = ref.current?.getContext("2d");
      if (!c || !live) return;
      c.globalCompositeOperation = "source-over";
      c.clearRect(0, 0, PX, PX);
      c.imageSmoothingQuality = "high";
      c.drawImage(zoneCanvas(map, lit, dark, half), 0, 0, PX, PX);
      c.globalCompositeOperation = "destination-in"; // on the slab only
      c.drawImage(im, 0, 0, PX, PX);
      c.globalCompositeOperation = "source-over";
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, slab, key, dark, half]);
  return (
    <>
      <img src={slab} alt="" style={{ left: cam.ox, top: cam.oy, width: cam.K, height: cam.K }} />
      <canvas ref={ref} width={PX} height={PX} aria-hidden="true"
        style={{ position: "absolute", left: cam.ox, top: cam.oy, width: cam.K, height: cam.K }} />
    </>
  );
}
