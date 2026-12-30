// The Hotels start screen: every hotel as a light on the globe.
import { useEffect } from "preact/hooks";
import { Start } from "./shell/shell.tsx";
import { withStage } from "./stage/view.tsx";
import { addPlace, FEATURED, getState } from "./store.ts";
import { hotels } from "./text.ts";

declare const __DATA__: string;

/** Takes off the lights that were left on for the way to a place. */
let off = () => {};
export const putOut = () => { off(); off = () => {}; };
let lights: Promise<number[]> | undefined;
const load = () => (lights ??= fetch(`${__DATA__}/lights.json`).then((r) => { if (!r.ok) throw new Error(`${r.status} for lights`); return r.json() as Promise<number[]>; }).catch((error: unknown) => { lights = undefined; throw error; }));

export function HotelStart() {
  const { lost } = getState();
  useEffect(() => withStage((stage) => {
    let gone = false;
    let mine = () => {};
    putOut();
    Promise.all([load(), import("./lights.ts")]).then(([list, { overlay }]) => { if (!gone) mine = stage.lay(overlay(list)); }).catch((error: unknown) => console.warn(error));
    return () => {
      gone = true;
      if (getState().side !== "hotels") return mine();
      // They stay until the map is at the place, so that it is one flight and not a new screen.
      const moved = stage.map.on("moveend", () => { if (getState().side !== "hotels") putOut(); });
      off = () => { moved.unsubscribe(); mine(); };
    };
  }), []);
  return (
    <Start title="Where are you headed?" lead="35,000 hotels from seven loyalty programs, plus where the airlines and long-distance trains go." over={[-46, 33]} spin
      look={{ credit: "Hotels: All The Places, Overture Maps", label: "The world, with a light wherever there are hotels" }}
      tries={FEATURED.map((f) => ({ name: f.name, note: hotels(f.count), go: () => addPlace(f.id) }))}
      {...(lost && { lost: "That place isn't on the map any more. Try searching for it." })} />
  );
}
