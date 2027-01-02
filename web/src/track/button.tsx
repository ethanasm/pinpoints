// The quiet way from a flight to Vacation Price Tracker. Only in a site built with PINPOINTS_TRACK=1 (tools/site/next.ts).
import { useEffect, useState } from "preact/hooks";
import { weekly } from "../flights/words.ts";
import { Dialog } from "../dialog.tsx";
import { CloseIcon, NextIcon } from "../icons.tsx";
import { getState } from "../store.ts";
import { flightsOf, question, trackLink, type Asked } from "./link.ts";
import mark from "./vpt.png";
import "./track.css";

const ACTION = "Track prices in Vacation Price Tracker";
const Words = () => <><img src={mark} alt="" width="18" height="18" /><span>{ACTION}</span><NextIcon /></>;

/** `travelers` has each one's ways there. One flight opens at once, and with several someone says which, because they take only one. */
export function Track({ travelers, route, ...asked }: { travelers: Parameters<typeof flightsOf>[0]; route?: string } & Asked) {
  const flights = flightsOf(travelers);
  const [open, setOpen] = useState(false);
  // Back and Forward can show another flight on the same card, and the browser can keep this page as it was to come back to.
  useEffect(() => {
    const shut = () => setOpen(false);
    for (const left of ["popstate", "pagehide"]) window.addEventListener(left, shut);
    return () => { for (const left of ["popstate", "pagehide"]) window.removeEventListener(left, shut); };
  }, []);
  if (!flights.length) return null;
  // In Saved, the same action appears once for each route.
  const label = route ? `${ACTION} for ${route}` : undefined;
  const link = (flight: (typeof flights)[number]) => trackLink("pinpoints", flight, asked);
  if (flights.length === 1) return <a class="quiet tracker" aria-label={label} href={link(flights[0]!)}><Words /></a>;
  const { phone } = getState();
  const title = question(flights);
  return (
    <>
      <button type="button" class="quiet tracker" aria-label={label} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}><Words /></button>
      {open && (
        <Dialog label={title} class={phone ? "menu up" : "menu"} hangs={!phone} onClose={() => setOpen(false)}>
          <div class="head"><h2 tabIndex={-1} autofocus>{title}</h2><button type="button" class="shut" aria-label="Close" onClick={() => setOpen(false)}><CloseIcon /></button></div>
          <div class="options">{flights.map((f) => (
            <a class="option flight" key={`${f.from.code} ${f.to.code}`} href={link(f)}>
              <span class="name"><b>{f.from.code} → {f.to.code}</b><span class="sub">{f.from.label} to {f.to.label}{f.n > 0 && <> · <span>{weekly(f.n)}</span></>}</span></span><NextIcon />
            </a>
          ))}</div>
        </Dialog>
      )}
    </>
  );
}
