import { render } from "preact";
import "@fontsource-variable/figtree/wght.css";
import "@fontsource/gabarito/600.css";
import "./style.css";
import { App } from "./app.tsx";
import { start } from "./store.ts";

// Safari on an iPhone on its side sometimes opens a new tab with the page pushed sideways by the width
// of the camera's strip. Nothing here scrolls sideways, so put it back.
const straighten = () => {
  if (window.scrollX) window.scrollTo(0, window.scrollY);
};
for (const event of ["load", "pageshow", "resize", "scroll"]) window.addEventListener(event, straighten);

const root = document.querySelector<HTMLElement>("#app")!;
start(() => render(<App />, root));
