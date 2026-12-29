import { CHAINS } from "../../shared/chains.ts";
import "./style.css";

// Placeholder until the map lands.
const app = document.querySelector<HTMLElement>("#app")!;

const title = document.createElement("h1");
title.textContent = "Pinpoints";

const intro = document.createElement("p");
const names = CHAINS.map((c) => c.name);
intro.textContent = `A free map for finding ${names.slice(0, -1).join(", ")} and ${names.at(-1)} hotels by region. The map is on its way.`;

const note = document.createElement("p");
note.className = "note";
note.textContent = "Not affiliated with, or endorsed by, any hotel company named here.";

app.append(title, intro, note);
