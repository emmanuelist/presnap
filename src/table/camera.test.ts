import { describe, expect, it } from "vitest";
import { fit, project, unproject } from "./camera";

describe("camera", () => {
  it("fits a box into a rect, centred", () => {
    const c = fit({ x0: 0.2, y0: 0.2, x1: 0.6, y1: 0.4 }, { x: 0, y: 0, w: 800, h: 400 });
    const [x, y] = project(c, 0.4, 0.3);
    expect(x).toBeCloseTo(400);
    expect(y).toBeCloseTo(200);
    expect(project(c, 0.2, 0.3)[0]).toBeCloseTo(0);
  });
  it("tilt keeps the centre fixed and makes the far edge narrower than the near edge", () => {
    const c = fit({ x0: 0, y0: 0, x1: 1, y1: 1 }, { x: 0, y: 0, w: 1000, h: 1000 }, 22);
    const [cx, cy] = project(c, 0.5, 0.5);
    expect(cx).toBeCloseTo(500);
    expect(cy).toBeCloseTo(500);
    const far = project(c, 1, 0)[0] - project(c, 0, 0)[0];
    const near = project(c, 1, 1)[0] - project(c, 0, 1)[0];
    expect(far).toBeLessThan(near);
  });
});

describe("unproject", () => {
  it("undoes project, tilted and lifted", () => {
    const n = 8, v = new Float32Array(n * n).map((_, k) => 0.004 + 0.002 * Math.sin(k)); // a bumpy ground, in map widths
    const c = fit({ x0: 0, y0: 0, x1: 1, y1: 1 }, { x: 0, y: 0, w: 1200, h: 800 }, 44, 1800, { n, v });
    for (const [wx, wy] of [[0.31, 0.42], [0.7, 0.2], [0.55, 0.81]] as [number, number][]) {
      const [X, Y] = project(c, wx, wy);
      const [ux, uy] = unproject(c, X, Y);
      expect(ux).toBeCloseTo(wx, 4);
      expect(uy).toBeCloseTo(wy, 4);
    }
  });
});
