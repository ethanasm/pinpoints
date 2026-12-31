// The front page for someone who hasn't signed in: the start screen's globe, with signing in where the search is.
import type { ComponentChildren, Ref } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { Mark } from "../icons.tsx";
import { Globe, MapCredit, useSize } from "../shell/frame.tsx";
import { isPhone, startGlobe } from "../shell/layout.ts";
import { lights } from "../shell/lit.ts";
import { withStage } from "../stage/view.tsx";
import { getState, set } from "../store.ts";
import { priceOf, type Prices, TRIAL_DAYS } from "./words.ts";

const HOTELS = "Hotels: All The Places, Overture Maps";

/** Whether to open on the globe before the server has said who is there. The page's own script in account.html asks the same. */
export const atFront = () => location.pathname === "/";

export function Front({ said, status, prices, notSold, children }: { said: string; status: Ref<HTMLParagraphElement>; prices: Prices | null; notSold: string; children: ComponentChildren }) {
  const size = useSize();
  const phone = isPhone(size);
  if (getState().phone !== phone) set({ phone });
  // On a phone the globe rises from under the buttons, however much is said above them.
  const hero = useRef<HTMLDivElement>(null);
  const [words, setWords] = useState(0);
  /** No room for a globe under the words, so it is only a hint behind them. */
  const low = phone && words > size.height - startGlobe(size, phone, words).radius;
  useLayoutEffect(() => { if (phone && hero.current) setWords(hero.current.offsetTop + hero.current.offsetHeight); });
  const page = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useLayoutEffect(() => { if (page.current) setScrolls(page.current.scrollHeight > page.current.clientHeight + 1); });
  // A screen reader says only what changes in a status that is already there.
  const [told, setTold] = useState("");
  useEffect(() => setTold(said), [said]);
  useLayoutEffect(() => {
    document.documentElement.classList.add("night");
    return () => document.documentElement.classList.remove("night");
  }, []);
  useEffect(() => withStage((stage) => {
    let off = () => {};
    let gone = false;
    lights().then((overlay) => { if (!gone) off = stage.lay(overlay); }).catch((error: unknown) => console.warn(error));
    return () => { gone = true; off(); };
  }), []);
  return (
    <Globe over={[-46, 33]} spin words={words} look={{ credit: HOTELS, label: "The world, with a light wherever there are hotels" }}>
      <div class={`start front${low ? " low" : ""}${scrolls ? " scrolls" : ""}`} ref={page}>
        <p class="word"><Mark size={phone ? 34 : 42} />Pinpoints</p>
        <div class="hero" ref={hero}>
          <h1 tabIndex={-1}>Where are you headed?</h1>
          <p class="lead">Find hotels by loyalty program, see which airlines fly there nonstop, and follow the long-distance trains, all on one map.</p>
          <p class="said" role="status" ref={status}>{told}</p>
          {prices && <p>Try it free for {TRIAL_DAYS} days. After that it's {priceOf(prices, "monthly")} or {priceOf(prices, "yearly")}{prices.taxIncluded ? ", VAT included" : ", plus tax where it applies"}. One subscription works on the website and on iPhone.</p>}
          {notSold && <p><b>{notSold}</b></p>}
          {children}
        </div>
        <div class="foots">
          <p>Not affiliated with, or endorsed by, any hotel company, airline or railway.</p>
          <p class="links"><a href="/terms">Terms</a> <a href="/privacy">Privacy policy</a> <a href="/support">Support</a></p>
          {(phone || scrolls) && <><p>{HOTELS}</p><MapCredit /></>}
        </div>
      </div>
    </Globe>
  );
}
