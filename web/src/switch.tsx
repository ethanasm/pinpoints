import { useLayoutEffect, useRef } from "preact/hooks";
import { getState, HAS_FLIGHTS, switchTo } from "./store.ts";

/** Set while switching: the button pressed is drawn again on the other side, and should keep the focus. */
let pressed = false;

/** Hotels or Flights, at the top of every screen. */
export function SideSwitch() {
  const { side } = getState();
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const own = box.current;
    if (pressed) own?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
    pressed = false;
    // The Flights side can take a moment to load, and then this is drawn again without a press.
    return () => { if (own?.contains(document.activeElement)) pressed = true; };
  }, []);
  if (!HAS_FLIGHTS) return null;
  const button = (to: typeof side, name: string) => <button type="button" aria-pressed={side === to} onClick={() => { pressed = side !== to; switchTo(to); }}>{name}</button>;
  return <div class="seg switch" role="group" aria-label="What to look for" ref={box}>{button("hotels", "Hotels")}{button("flights", "Flights")}</div>;
}
