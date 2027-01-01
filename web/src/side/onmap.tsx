import { useLayoutEffect, useRef } from "preact/hooks";
import type { Ground } from "../basemap.ts";
import { useOnStage } from "../stage/view.tsx";
import type { Focus, LineLook, Lines } from "./lines.ts";
import type { Scene } from "./scene.ts";
import type { Tracks } from "./tracks.ts";

let handle: Lines | null = null;
/** Marks a place's routes while its row is pointed at. Not state: nothing else on the page changes. */
export const hoverPlace = (id: string) => handle?.hover(id);

const NONE: readonly string[] = [];
/** Draws a scene on the map under the page, and keeps it in step. `picked` stands out for as long as it is open. `focus` is for one route of many: that one by itself, or all of them with it. `move` false leaves the map where it is, as on the start screen. */
export function useLines({ scene, ground, tracks, look, picked = NONE, focus, move = true, onPick, onHover }: { scene: Scene | null; ground: Ground; tracks?: Tracks | "loading"; look: LineLook; picked?: readonly string[]; focus?: Focus | undefined; move?: boolean; onPick: (id: string) => void; onHover?: (id: string) => void }): void {
  const now = useRef({ scene, ground, tracks, picked, focus, move, onPick, onHover });
  now.current = { scene, ground, tracks, picked, focus, move, onPick, onHover };
  const draw = (lines: Lines | null) => {
    const { scene, ground, tracks, picked, focus, move } = now.current;
    if (scene) lines?.draw(scene, ground, tracks, move);
    lines?.pick(picked, focus);
  };
  const lines = useOnStage(() => import("./lines.ts").then(({ createLines }) => (stage) => {
    const own = createLines(stage, look, { pick: (id) => now.current.onPick(id), hover: (id) => now.current.onHover?.(id) });
    const { destroy } = own;
    return { ...own, destroy() { if (handle?.draw === own.draw) handle = null; destroy(); } };
  }), (made) => { handle = made; draw(made); });
  useLayoutEffect(() => draw(lines.current), [scene, ground, tracks, picked.join(), focus, move]);
}
