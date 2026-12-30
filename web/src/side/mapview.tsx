import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { getState, type MapProblem } from "../store.ts";
import type { LineMap } from "./map.ts";
import type { Look, Scene } from "./scene.ts";
import type { Tracks } from "./tracks.ts";

let handle: LineMap | null = null;
/** Marks a place's routes while its row is hovered. Not state: nothing else on the page changes. */
export const hoverPlace = (id: string) => handle?.hover(id);

/** `tracks` are for lines along the railway, "loading" until they are here. `children` go on top of the map, such as what its colours mean. */
export function MapView({ scene, tracks, look, name, problem, onProblem, onPick, children }: { scene: Scene; tracks?: Tracks | "loading"; look: Look; name: string; problem: MapProblem; onProblem: (problem: MapProblem) => void; onPick: (id: string) => void; children?: ComponentChildren }) {
  const box = useRef<HTMLDivElement>(null);
  const now = useRef({ scene, tracks, onPick, onProblem, problem });
  now.current = { scene, tracks, onPick, onProblem, problem };
  const { phone } = getState();
  const open = () => {
    let gone = false;
    import("./map.ts").then(({ createLineMap }) => {
      if (gone || !box.current) return;
      handle = createLineMap(box.current, () => getState().phone, look, { pick: (id) => now.current.onPick(id), problem: (p) => now.current.onProblem(p) });
      handle.draw(now.current.scene, now.current.tracks);
      if (now.current.problem === "map") now.current.onProblem("");
    }).catch((error: unknown) => {
      // No WebGL, or the file didn't arrive. The list carries on without it.
      console.warn(error);
      if (!gone) now.current.onProblem("map");
    });
    return () => {
      gone = true;
      handle?.destroy();
      handle = null;
    };
  };
  useEffect(open, []);
  useLayoutEffect(() => handle?.draw(scene, tracks), [scene, tracks]);
  return (
    <section class="map" aria-label={`Map of ${name}`}>
      <div class="ground" ref={box} />
      {!problem && children}
      {problem && (
        <div class="trouble" role="status">
          <p><b>{problem === "tiles" ? "The map background isn't loading." : "The map isn't loading."}</b> {phone ? "The list still works." : "The list on the left still works."}</p>
          <button type="button" class="quiet" onClick={() => { onProblem(""); if (handle) handle.retry(); else open(); }}>Try again</button>
        </div>
      )}
    </section>
  );
}
