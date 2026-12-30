// Google's own panel with a hotel's star rating and photos. Google draws it: its terms allow that
// beside a map that isn't Google's, but not its raw ratings and photos, and not keeping either.
// Finding the hotel and showing it are two requests, and there is a daily limit, so Google is only
// asked once a hotel stays open.
import { useEffect, useRef, useState } from "preact/hooks";
import { boxAround, km } from "../../shared/geo.ts";
import type { Hotel } from "./data.ts";
import { addressLine } from "./text.ts";

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

declare const __GOOGLE_KEY__: string;
export const HAS_GOOGLE = !!__GOOGLE_KEY__;

/** Set by our server for visitors from places where the law wants a yes before Google gets their address. */
const ASKS = document.documentElement.hasAttribute("data-ask-google");
/** Said yes, for as long as the page stays open. */
let agreed = false;
const unasked = () => ASKS && !agreed;

/** How long a hotel has to stay open first, in milliseconds. */
const SETTLE = 400;
const PATIENCE = 10_000;
/** Google usually answers within 3.5 seconds. After this, the card stops counting on it for a link. */
const SLOW = 4_000;
/** How long an empty panel takes to close, in milliseconds. */
const CLOSE = 180;
/** How far Google's place may be from ours, in kilometres. */
const NEAR = 0.5;
const NEAR_IF_APPROXIMATE = 5;
/**
 * Further away than this, Google may mean another hotel. The same goes when we have another hotel
 * this close, or only a rough position.
 */
const SURE = 0.1;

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
/** Google showed nothing the last time it was asked. The next panel then keeps no room until it does, so that the card doesn't jump for every hotel. */
let doubt = false;
/** Takes down the panel that is waiting, if there is one. */
let giveUpNow: (() => void) | null = null;

/** Loads Google's code the first time a hotel needs it, and again if that failed. */
function load(): Promise<unknown> {
  library ??= new Promise<void>((done, fail) => {
    page.googleReady = done;
    page.gm_authFailure = () => {
      refused = true;
      giveUpNow?.();
    };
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

type Search = HTMLElement & { places?: { id: string; location?: { lat(): number; lng(): number } | null }[] };

interface Match { id: string; sure: boolean }

/** Google's places for the hotels opened on this visit. Only its ids are kept, which its terms allow. */
const matches = new Map<string, Match>();

/**
 * Looks the hotel up by name and address, close to where we have it. Google only has an element for
 * this, and it doesn't search unless it has something to show, though the details replace it.
 */
function search(hotel: Hotel): Search {
  const [west, south, east, north] = boxAround(hotel, hotel.approx ? NEAR_IF_APPROXIMATE : NEAR);
  return make("gmp-place-search", {},
    make("gmp-place-text-search-request", { "text-query": addressLine(hotel), "included-type": "lodging", "max-result-count": "1", "location-restriction": `${south},${west}|${north},${east}` }),
    make("gmp-place-standard-content"));
}

/** Google's compact panel, upright: a photo that opens the rest, then the name and rating. */
function details({ id, sure }: Match): HTMLElement {
  return make("gmp-place-details-compact", { orientation: "vertical" },
    make("gmp-place-details-place-request", { place: id }),
    // Its name is on the card already, so Google's only shows when that may be another hotel.
    ...(sure ? [] : [make("gmp-place-name")]), make("gmp-place-media", { "lightbox-preferred": "" }), make("gmp-place-rating"), make("gmp-place-attribution"));
}

/** Google's full-screen photos are open. It doesn't say so, but they cover the page's corner. */
export function photosOpen(): boolean {
  return !!document.elementFromPoint(1, 1)?.closest(".google");
}

/** The button goes away once it is pressed, so the card's title takes the focus. */
const focusTitle = (button: HTMLElement) => button.closest(".card")?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });

/** Google's panel, or first the question whether to load it. */
export function GooglePanel(props: { hotel: Hotel; others: Hotel[]; onAnswer: (shown: boolean) => void }) {
  const [asking, setAsking] = useState(unasked);
  // The card has its own link to Google Maps when Google shows nothing.
  useEffect(() => { if (asking) props.onAnswer(false); }, []);
  if (!asking) return <Panel {...props} />;
  return (
    <div class="ask-google">
      <button type="button" class="quiet" onClick={(e) => { agreed = true; setAsking(false); focusTitle(e.currentTarget); }}>Show Google ratings and photos</button>
      <p>Google then gets your IP address and which hotels you open.</p>
    </div>
  );
}

/** Shows nothing at all when Google has no such hotel, the day's limit is used up, or it is blocked. */
function Panel({ hotel, others, onAnswer }: { hotel: Hotel; others: Hotel[]; onAnswer: (shown: boolean) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"waiting" | "shown" | "none">(refused ? "none" : "waiting");
  const [slim] = useState(doubt);
  useEffect(() => {
    let gone = false;
    let giveUp = 0;
    const none = () => {
      if (gone) return;
      // Whatever Google still answers comes too late.
      gone = true;
      clearTimeout(settle);
      clearTimeout(giveUp);
      doubt = true;
      const own = box.current;
      own?.replaceChildren();
      if (!own?.offsetHeight || calm()) setState("none");
      else own.animate([{ height: `${own.offsetHeight}px` }, { height: "0", marginBottom: "0" }], { duration: CLOSE, easing: "ease-out", fill: "forwards" }).onfinish = () => setState("none");
      clearTimeout(slow);
      onAnswer(false);
    };
    const slow = window.setTimeout(() => onAnswer(false), SLOW);
    const settle = window.setTimeout(() => {
      giveUp = window.setTimeout(none, PATIENCE);
      load().then(() => {
        if (gone || !box.current) return;
        const show = (match: Match) => {
          if (gone) return;
          const element = details(match);
          element.addEventListener("gmp-load", () => {
            if (gone) return;
            clearTimeout(giveUp);
            clearTimeout(slow);
            doubt = false;
            setState("shown");
            onAnswer(true);
          });
          element.addEventListener("gmp-error", none);
          box.current?.replaceChildren(element);
        };
        const known = matches.get(hotel.id);
        if (known) return show(known);
        const found = search(hotel);
        found.addEventListener("gmp-load", () => {
          const place = found.places?.[0];
          if (!place) return none();
          const at = place.location;
          const match = { id: place.id, sure: !hotel.approx && !others.some((h) => h !== hotel && km(h, hotel) < SURE) && !!at && km(hotel, { lat: at.lat(), lon: at.lng() }) < SURE };
          matches.set(hotel.id, match);
          show(match);
        });
        found.addEventListener("gmp-error", none);
        box.current.replaceChildren(found);
      }).catch(none);
    }, SETTLE);
    giveUpNow = none;
    if (refused) none();
    return () => {
      gone = true;
      if (giveUpNow === none) giveUpNow = null;
      clearTimeout(slow);
      clearTimeout(settle);
      clearTimeout(giveUp);
    };
  }, []);
  if (state === "none") return null;
  return <div class={`google ${state}${slim ? " slim" : ""}`} ref={box} role="group" aria-label="Rating and photos from Google Maps" aria-busy={state === "waiting"} />;
}
