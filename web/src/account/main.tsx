import { render } from "preact";
import { AccountPage } from "./page.tsx";

const root = document.querySelector<HTMLElement>("#account")!;
root.replaceChildren();
render(<AccountPage />, root);
