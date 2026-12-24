import { useState } from "react";
import type { MapData } from "../types";
import { tiltShown, type Cam } from "./camera";
import { floorPicture, pictureBox } from "./slab";

/**
 * The map as a model, inside the tilted .tb-floor: the flat picture, and the tilted one fading in as the table
 * tilts (full at 20 degrees). The flat picture loads first; the tilted one follows while the tape plays.
 */
export function Ground({ map, cam, filter }: { map: Pick<MapData, "map" | "ground">; cam: Cam; filter?: string }) {
  const shown = tiltShown(cam.tilt);
  const [flatReady, setFlatReady] = useState(false);
  // a picture that fails to load (a dropped connection) tries once more
  const again = (e: React.SyntheticEvent<HTMLImageElement>) => { const im = e.currentTarget; if (!im.dataset.again) { im.dataset.again = "1"; im.src = `${im.src}?again`; } };
  const style = { ...pictureBox(map, cam).place, filter };
  return (
    <>
      {shown < 1 && <img src={floorPicture(map, "flat")} alt="" decoding="async" onLoad={() => setFlatReady(true)} onError={again} style={style} />}
      {(shown > 0 || flatReady) && (
        <img src={floorPicture(map, "tilt")} alt="" decoding="async" fetchPriority={shown > 0 ? "high" : "low"} onError={again} style={{ ...style, opacity: shown }} />
      )}
    </>
  );
}
