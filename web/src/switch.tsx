import { useLayoutEffect, useRef } from "preact/hooks";
import { PinIcon, PlaneIcon, TrainIcon } from "./icons.tsx";
import { getState, HAS_FLIGHTS, HAS_TRAINS, switchTo } from "./store.ts";

/** Set while switching: the button pressed is drawn again on the other side, and should keep the focus. */
let pressed = false;

/** Hotels, Flights or Trains, at the top of every screen. */
export function SideSwitch() {
  const { side } = getState();
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const own = box.current;
    if (pressed) own?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
    pressed = false;
    // The other sides can take a moment to load, and then this is drawn again without a press.
    return () => { if (own?.contains(document.activeElement)) pressed = true; };
  }, []);
  if (!HAS_FLIGHTS && !HAS_TRAINS) return null;
  const button = (to: typeof side, name: string, Icon: () => preact.JSX.Element) => <button type="button" aria-pressed={side === to} onClick={() => { pressed = side !== to; switchTo(to); }}><Icon /><span>{name}</span></button>;
  return <div class="seg switch" role="group" aria-label="What to look for" ref={box}>{button("hotels", "Hotels", PinIcon)}{HAS_FLIGHTS && button("flights", "Flights", PlaneIcon)}{HAS_TRAINS && button("trains", "Trains", TrainIcon)}</div>;
}
