import { useEffect, useRef } from "react";
import type { MapData } from "../types";
import type { Cam } from "./camera";
import { zoneCanvas } from "./zones";
import { Ground } from "./Ground";
import { floorMaskUrl, pictureBox, viewFor } from "./slab";

const PX = 1000;
const images = new Map<string, Promise<HTMLImageElement>>();
const load = (src: string) => {
  // a mask that fails to load tries once more, then the floor simply stays unlit
  if (!images.has(src)) images.set(src, new Promise((ok, no) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => { im.onerror = () => no(new Error(src)); im.src = `${src}?again`; };
    im.src = src;
  }));
  return images.get(src)!;
};

/**
 * The model with the light on it: the `lit` sides stay bright and everything else steps
 * back (`half` steps back half as far), cut to the block's shape in the picture on show.
 * Sits inside the tilted .tb-floor.
 */
export function LitFloor({ map, cam, lit, dark = 0.55, half }: {
  map: MapData; cam: Cam; lit: string[]; dark?: number; half?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = lit.join();
  const mask = floorMaskUrl(map, viewFor(cam.tilt));
  useEffect(() => {
    let live = true;
    load(mask).then((im) => {
      const c = ref.current?.getContext("2d");
      if (!c || !live) return;
      c.globalCompositeOperation = "source-over";
      c.clearRect(0, 0, PX, PX);
      c.imageSmoothingQuality = "high";
      const { o, u } = pictureBox(map, cam).inner(PX);
      c.drawImage(zoneCanvas(map, lit, dark, half), o, o, u, u);
      c.globalCompositeOperation = "destination-in"; // on the slab only
      c.drawImage(im, 0, 0, PX, PX);
      c.globalCompositeOperation = "source-over";
    }).catch(() => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, mask, key, dark, half]);
  return (
    <>
      <Ground map={map} cam={cam} />
      <canvas ref={ref} width={PX} height={PX} aria-hidden="true"
        style={{ position: "absolute", ...pictureBox(map, cam).place }} />
    </>
  );
}
