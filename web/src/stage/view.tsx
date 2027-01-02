// Puts the map under the page, and lets each side work with it once it is there. The page never waits for it.
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import type { Ground } from "../basemap.ts";
import { getState, set } from "../store.ts";
import type { Cover } from "./camera.ts";
import type { Stage } from "./stage.ts";

declare const __NEXT__: boolean;
let stage: Stage | null = null;
/** The map's own element. It outlives the screen it is on, so that the map flies from one to the next. */
const ground = document.createElement("div");
ground.className = "ground";
let opening = false;
/** What the screen on show wants of the map, which may not be the screen that began to load it. */
let wanted: { ground: Ground; cover: Cover; credit: string };
const waiting = new Set<(stage: Stage) => void>();
/** What didn't arrive, such as a side's code for the map. "Try again" is for these too. */
const broken = new Set<() => void>();

/** Runs once the map is there, which may be never. What `work` returns undoes it, when the returned function is called. */
export function withStage(work: (stage: Stage) => void | (() => void)): () => void {
  let undo: void | (() => void);
  const run = (s: Stage) => { undo = work(s); };
  if (stage) run(stage);
  else waiting.add(run);
  return () => { waiting.delete(run); undo?.(); };
}

/** Something a side draws on the map, for as long as the component is there. `load` gets its code, and nothing is made for a side that has gone by then. */
export function useOnStage<T extends { destroy(): void }>(load: () => Promise<(stage: Stage) => T>, ready: (made: T) => void): { readonly current: T | null } {
  const made = useRef<T | null>(null);
  useEffect(() => withStage((s) => {
    let gone = false;
    const start = () => void load().then((make) => {
      if (gone) return;
      const own = make(s);
      made.current = own;
      ready(own);
    }).catch((error: unknown) => { console.warn(error); if (!gone) { broken.add(start); set({ mapProblem: "map" }); } });
    start();
    return () => { gone = true;
      made.current?.destroy();
      made.current = null;
      // The next side may have all it needs.
      if (broken.delete(start) && !broken.size && getState().mapProblem === "map") set({ mapProblem: "" });
    };
  }), []);
  return made;
}

/** `quiet` keeps trouble with the map to itself, on the start screen, where it is only a picture. */
export function StageView({ ground: look, cover, credit, label, quiet }: { ground: Ground; cover: Cover; credit: string; label: string; quiet: boolean }) {
  const box = useRef<HTMLElement>(null);
  wanted = { ground: look, cover, credit };
  const { mapProblem, phone } = getState();
  const open = () => {
    if (stage || opening) return;
    opening = true;
    import("./stage.ts").then(({ openStage }) => {
      const own = openStage(ground, wanted, (mapProblem) => { if (mapProblem || !broken.size) set({ mapProblem }); });
      own.credit(wanted.credit);
      stage = own;
      ground.classList.add("here");
      if (getState().mapProblem === "map") set({ mapProblem: "" });
      for (const work of [...waiting]) work(own);
      waiting.clear();
      // No WebGL, or the file didn't arrive. The list carries on without it.
    }).catch((error: unknown) => { console.warn(error); set({ mapProblem: "map" }); }).finally(() => { opening = false; });
  };
  useLayoutEffect(() => { box.current?.prepend(ground); }, []);
  // After the first paint, which the map would hold up.
  useEffect(() => { const id = setTimeout(open, 0); return () => clearTimeout(id); }, []);
  useLayoutEffect(() => stage?.cover(cover), [cover.top, cover.right, cover.bottom, cover.left]);
  // What was shown before the note came is shown again beside it, as after the window changes. A map on its way goes there by itself (stage.ts), and someone moving it is left alone.
  const noted = __NEXT__ && phone && !!mapProblem && !quiet;
  useLayoutEffect(() => { if (noted && stage && !stage.map.isMoving()) stage.map.resize(); }, [noted]);
  useLayoutEffect(() => stage?.ground(look), [look]);
  useLayoutEffect(() => stage?.credit(credit), [credit, phone]);
  return (
    <section class="map" aria-label={label} ref={box}>
      {mapProblem && !quiet && (
        <div class="trouble" role="status">
          <p><b>{mapProblem === "tiles" ? "The map background isn't loading." : "The map isn't loading."}</b> <span class="rest">The list still works.</span></p>
          <button type="button" class="quiet" onClick={() => { set({ mapProblem: "" }); const again = [...broken]; broken.clear(); for (const start of again) start(); if (!stage) open(); else if (mapProblem === "tiles") stage.retry(); }}>Try again</button>
        </div>
      )}
    </section>
  );
}
