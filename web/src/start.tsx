// The Hotels start screen: every hotel as a light on the globe.
import { useEffect } from "preact/hooks";
import { lights } from "./shell/lit.ts";
import { Start } from "./shell/shell.tsx";
import { withStage } from "./stage/view.tsx";
import { addPlace, FEATURED, getState } from "./store.ts";
import { hotels } from "./text.ts";

/** Takes off the lights that were left on for the way to a place. */
let off = () => {};
export const putOut = () => { off(); off = () => {}; };

export function HotelStart() {
  const { lost } = getState();
  useEffect(() => withStage((stage) => {
    let gone = false;
    let mine = () => {};
    putOut();
    lights().then((overlay) => { if (!gone) mine = stage.lay(overlay); }).catch((error: unknown) => console.warn(error));
    return () => {
      gone = true;
      if (getState().side !== "hotels") return mine();
      // They stay until the map is at the place, so that it is one flight and not a new screen.
      const moved = stage.map.on("moveend", () => { if (getState().side !== "hotels") putOut(); });
      off = () => { moved.unsubscribe(); mine(); };
    };
  }), []);
  return (
    <Start title="Where are you headed?" lead="35,000 hotels from eight loyalty programs, plus where the airlines and long-distance trains go." over={[-46, 33]} spin
      look={{ credit: "Hotels: All The Places, Overture Maps", label: "The world, with a light wherever there are hotels" }}
      tries={FEATURED.map((f) => ({ name: f.name, note: hotels(f.count), go: () => addPlace(f.id) }))}
      {...(lost && { lost: "That place isn't on the map any more. Try searching for it." })} />
  );
}
