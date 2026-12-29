import { render } from "preact";
import "@fontsource-variable/figtree/wght.css";
import "@fontsource/gabarito/600.css";
import "./style.css";
import { App } from "./app.tsx";
import { start } from "./store.ts";

const root = document.querySelector<HTMLElement>("#app")!;
start(() => render(<App />, root));
