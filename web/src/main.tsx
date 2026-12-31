import { render } from "preact";
import "@fontsource-variable/figtree/wght.css";
import "@fontsource/gabarito/600.css";
import "./style.css";
import "./hotels.css";
import { App } from "./app.tsx";
import { mayHavePaid } from "./account/bought.ts";
import { start } from "./store.ts";

declare const __PAID__: boolean;

// Safari on an iPhone on its side sometimes opens a new tab with the page pushed sideways by the width
// of the camera's strip. Put it back. A page someone has zoomed into is
// moved to the right instead, or on purpose.
const straighten = () => {
  if (window.scrollX < 0 && (window.visualViewport?.scale ?? 1) === 1) window.scrollTo(0, window.scrollY);
};
for (const event of ["resize", "scroll"]) window.addEventListener(event, straighten);

const root = document.querySelector<HTMLElement>("#app")!;
start(() => render(<App />, root));
if (__PAID__ && mayHavePaid()) import("./account/thanks.tsx").then((m) => m.thankOnMap()).catch((error: unknown) => console.warn(error));
