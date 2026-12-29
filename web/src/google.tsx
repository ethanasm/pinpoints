// Google's own panel with a hotel's star rating and photos. Google draws it: its terms allow that
// beside a map that isn't Google's, but not its raw ratings and photos, and not keeping either.
// Every panel counts towards a daily limit, so one is only asked for once a hotel stays open.
import { useEffect, useRef, useState } from "preact/hooks";
import { boxAround } from "../../shared/geo.ts";
import type { Hotel } from "./data.ts";
import { addressLine } from "./text.ts";

declare const __GOOGLE_KEY__: string;
export const HAS_GOOGLE = !!__GOOGLE_KEY__;

/** How long a hotel has to stay open first, in milliseconds. */
const SETTLE = 400;
const PATIENCE = 10_000;
/** How far Google's place may be from ours, in kilometres. */
const NEAR = 0.5;
const NEAR_IF_APPROXIMATE = 5;

interface GoogleWindow {
  google?: { maps: { importLibrary(name: string): Promise<unknown> } };
  googleReady?: () => void;
  /** Google calls this when it refuses the key. */
  gm_authFailure?: () => void;
}
const page = window as unknown as GoogleWindow;

let library: Promise<unknown> | null = null;
/** Google refused the key, so there is no use in asking again. */
let refused = false;

/** Loads Google's code the first time a hotel needs it, and again if that failed. */
function load(): Promise<unknown> {
  library ??= new Promise<void>((done, fail) => {
    page.googleReady = done;
    page.gm_authFailure = () => { refused = true; };
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({ key: __GOOGLE_KEY__, v: "weekly", loading: "async", callback: "googleReady" })}`;
    script.onerror = () => {
      script.remove();
      fail(new Error("Google's code didn't load"));
    };
    document.head.append(script);
  }).then(() => page.google!.maps.importLibrary("places")).catch((error: unknown) => {
    library = null;
    throw error;
  });
  return library;
}

function make(tag: string, attributes: Record<string, string> = {}, ...children: Element[]): HTMLElement {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...children);
  return element;
}

/** One search result: the hotel, looked up by name and address close to where we have it. */
function panel(hotel: Hotel): HTMLElement {
  const [west, south, east, north] = boxAround(hotel, hotel.approx ? NEAR_IF_APPROXIMATE : NEAR);
  return make("gmp-place-search", { "attribution-position": "BOTTOM" },
    make("gmp-place-text-search-request", { "text-query": addressLine(hotel), "included-type": "lodging", "max-result-count": "1", "location-restriction": `${south},${west}|${north},${east}` }),
    make("gmp-place-content-config", {}, make("gmp-place-media", { "lightbox-preferred": "", "preferred-size": "LARGE" }), make("gmp-place-rating"), make("gmp-place-attribution")));
}

/** Shows nothing at all when Google has no such hotel, the day's limit is used up, or it is blocked. */
export function GooglePanel({ hotel }: { hotel: Hotel }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"waiting" | "shown" | "none">("waiting");
  useEffect(() => {
    let gone = false;
    let giveUp = 0;
    const none = () => {
      if (gone) return;
      box.current?.replaceChildren();
      setState("none");
    };
    const settle = window.setTimeout(() => {
      giveUp = window.setTimeout(none, PATIENCE);
      load().then(() => {
        if (gone || !box.current) return;
        if (refused) return none();
        const element = panel(hotel) as HTMLElement & { places?: unknown[] };
        element.addEventListener("gmp-load", () => {
          clearTimeout(giveUp);
          if (!element.places?.length) none();
          else if (!gone) setState("shown");
        });
        element.addEventListener("gmp-error", none);
        box.current.replaceChildren(element);
      }).catch(none);
    }, SETTLE);
    return () => {
      gone = true;
      clearTimeout(settle);
      clearTimeout(giveUp);
    };
  }, []);
  if (state === "none") return null;
  return <div class={`google ${state}`} ref={box} role="group" aria-label="Rating and photos from Google Maps" aria-busy={state === "waiting"} />;
}
