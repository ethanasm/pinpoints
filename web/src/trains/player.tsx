// Plays a trip on the map: a train that runs along the real railway, by itself or by hand, and the bar that moves it.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { PauseIcon, PlayIcon } from "../icons.tsx";
import { Tracks } from "../side/tracks.ts";
import { useOnStage } from "../stage/view.tsx";
import type { Trip } from "./net.ts";
import { playFor, rideOf, rideWords, ridden, spotAt, type Ride, type Spot } from "./ride.ts";
import type { Way } from "./way.ts";

type Lines = [number, number][][];
const NONE: Lines = [];
/** How often the list and the line keep up with a train that is playing, in milliseconds. The train itself moves on every frame. */
const TELL = 120;

export interface Riding {
  ride: Ride;
  spot: Spot;
  t: number;
  playing: boolean;
  seek(t: number): void;
  toggle(): void;
}

let light = (_: Lines | null) => {};
/** Draws a way in coral while its row is pointed at. Null takes it off again. */
export const lightWay = (lines: Lines | null) => light(lines);

/** Draws the trip, or without one the `lines`, and says where the train is. */
export function useRide(trip: Trip | undefined, lines: Lines, tracks: Tracks | "loading" | undefined): Riding | undefined {
  const ride = useMemo(() => trip && rideOf(trip, tracks instanceof Tracks ? tracks : undefined), [trip, tracks]);
  // Another train starts from the beginning.
  const [state, set] = useState<{ of?: Trip | undefined; t: number; on: boolean }>({ t: 0, on: false });
  const { t, on } = state.of === trip ? state : { t: 0, on: false };
  const spot = useMemo(() => ride && spotAt(ride, t), [ride, t]);
  const paint = useRef(() => {});
  const way = useOnStage<Way>(async () => {
    // After the lines of the page, so that it is on top of them.
    await import("../side/lines.ts");
    return (await import("./way.ts")).createWay;
  }, () => paint.current());
  paint.current = () => {
    // Nothing is drawn straight until it is known whether there is a railway to follow.
    if (ride && spot && tracks !== "loading") way.current?.draw(ridden(ride, spot), spot.point);
    else way.current?.draw(ride ? NONE : lines);
  };
  useLayoutEffect(() => paint.current(), [ride, spot, lines, tracks]);
  useEffect(() => {
    const own = (over: Lines | null) => { if (over) way.current?.draw(over); else paint.current(); };
    light = own;
    return () => { if (light === own) light = () => {}; };
  }, []);
  useEffect(() => {
    if (!on || !ride) return;
    const speed = ride.minutes / playFor(ride) / 1000;
    let [at, was, told] = [t, performance.now(), 0];
    let behind = ridden(ride, spotAt(ride, at));
    let id = requestAnimationFrame(function step(now) {
      at = Math.min(ride.minutes, at + Math.max(0, Math.min(100, now - was)) * speed);
      was = now;
      const over = at >= ride.minutes;
      if (over || now - told > TELL) {
        told = now;
        behind = ridden(ride, spotAt(ride, at));
        // Unless it was paused or moved by hand since the last frame.
        set((was) => (was.on && was.of === trip ? { of: trip, t: at, on: !over } : was));
      } else if (tracks !== "loading") way.current?.draw(behind, spotAt(ride, at).point);
      if (!over) id = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(id);
  }, [on, ride]);
  if (!ride || !spot) return undefined;
  return { ride, spot, t, playing: on, seek: (t) => set({ of: trip, t, on: false }), toggle: () => set({ of: trip, t: t >= ride.minutes ? 0 : t, on: !on }) };
}

const still = window.matchMedia("(prefers-reduced-motion: reduce)");

export function RideBar({ riding }: { riding: Riding }) {
  const { ride, spot, t, playing, seek, toggle } = riding;
  // Read once on mount. Polling matches on every playback frame can preempt the change event.
  const [reduced, setReduced] = useState(() => still.matches);
  const button = useRef<HTMLButtonElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const current = useRef(riding);
  current.current = riding;
  useLayoutEffect(() => {
    const change = () => {
      if (still.matches) {
        // Seeking pauses the trip. Keep the last position and never restart it on a settings change.
        const at = current.current;
        if (at.playing) at.seek(at.t);
        if (document.activeElement === button.current) slider.current?.focus({ preventScroll: true });
      }
      setReduced(still.matches);
    };
    still.addEventListener("change", change);
    return () => still.removeEventListener("change", change);
  }, []);
  const { where, time } = rideWords(ride, spot, t);
  return (
    <div class="ride" role="group" aria-label="The trip on the map">
      {/* Someone who asked for less movement moves the train by hand. */}
      {!reduced && <button ref={button} type="button" aria-label={playing ? "Pause the trip" : "Play the trip"} onClick={toggle}>{playing ? <PauseIcon /> : <PlayIcon />}</button>}
      <label><span><span>{where}</span><span>{time}</span></span>
        <input ref={slider} type="range" min={0} max={ride.minutes} step={1} value={Math.round(t)} aria-label="Where the train is" aria-valuetext={`${where}, ${time}`} style={{ "--p": `${((t / ride.minutes) * 100).toFixed(2)}%` }} onInput={(event) => seek(event.currentTarget.valueAsNumber)} />
      </label>
    </div>
  );
}
