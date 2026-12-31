// Small lights that drift along the flight routes. They have a canvas of their own over the map, so the map isn't drawn again for each step.
import type { Stage } from "../stage/stage.ts";

type Point = [lon: number, lat: number];

/** How long one light takes from end to end, in milliseconds. Slow, so that it is something to notice and not to watch. */
export const period = (points: Point[]) => 8000 + points.length * 300;

/** Where along the line a light is, `part` of the way. */
export function along(points: Point[], part: number): Point {
  const at = Math.max(0, Math.min(1, part)) * (points.length - 1);
  const i = Math.min(points.length - 2, Math.floor(at));
  const [a, b] = [points[i]!, points[i + 1]!];
  return [a[0] + (b[0] - a[0]) * (at - i), a[1] + (b[1] - a[1]) * (at - i)];
}

/** Sets each route's light off at a moment of its own, always the same one. */
export const headStart = (points: Point[]) => { const [lon, lat] = points.at(-1)!; return Math.abs(lat * 7 + lon * 3) % 1; };

/** As often as they are drawn, in milliseconds. */
const STEP = 33;

export function drift(stage: Stage, routes: () => Point[][]): () => void {
  const { map } = stage;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  // Over the lines and under the names.
  map.getCanvas().after(canvas);
  const pen = canvas.getContext("2d");
  let last = 0;
  let frame = 0;
  const draw = (now: number) => {
    frame = requestAnimationFrame(draw);
    if (!pen || now - last < STEP) return;
    last = now;
    const { clientWidth: width, clientHeight: height } = map.getContainer();
    const dense = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(width * dense) || canvas.height !== Math.round(height * dense)) { canvas.width = Math.round(width * dense); canvas.height = Math.round(height * dense); }
    pen.setTransform(dense, 0, 0, dense, 0, 0);
    pen.clearRect(0, 0, width, height);
    pen.fillStyle = "#ffffff";
    for (const points of routes()) {
      const [lon, lat] = along(points, (now / period(points) + headStart(points)) % 1);
      if (stage.behind(lon, lat)) continue;
      const { x, y } = map.project([lon, lat]);
      pen.beginPath();
      pen.arc(x, y, 1.8, 0, 7);
      pen.fill();
    }
  };
  frame = requestAnimationFrame(draw);
  return () => { cancelAnimationFrame(frame); canvas.remove(); };
}
