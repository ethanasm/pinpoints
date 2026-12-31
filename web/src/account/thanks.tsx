// Thanks someone for subscribing on this website, once.
import { render } from "preact";
import { Dialog } from "../dialog.tsx";
import { forgetPaying, mayHavePaid } from "./bought.ts";
import "./thanks.css";
import { boughtHere, type Subscription, thanks } from "./words.ts";

/** What to thank them for, if they have just paid here. Says so only once. */
export function toThank(subscriptions: Subscription[]): Subscription | null {
  const bought = mayHavePaid() ? boughtHere(subscriptions, Date.now() / 1000) : undefined;
  if (bought) forgetPaying();
  return bought ?? null;
}

/** `map` is where to go on to, from a page that isn't the map. */
export function Thanks({ of, map, onClose }: { of: Subscription; map?: string; onClose: () => void }) {
  return (
    <Dialog label="Thank you for subscribing" class="thanks" onClose={onClose}>
      <h2 tabIndex={-1} autofocus>Thank you for subscribing</h2>
      {thanks(of).map((line) => <p key={line}>{line}</p>)}
      <div class="answers">
        {map
          ? <><a class="solid" href={map}>Open Pinpoints</a><button type="button" class="quiet" onClick={onClose}>See my account</button></>
          : <button type="button" class="solid" onClick={onClose}>Done</button>}
      </div>
    </Dialog>
  );
}

/** On the map, for someone who came back from paying by themselves. The map never waits for this. */
export async function thankOnMap(): Promise<void> {
  const res = await fetch("/api/account", { cache: "no-store" });
  if (!res.ok) return;
  const bought = toThank(((await res.json()) as { subscriptions?: Subscription[] }).subscriptions ?? []);
  if (!bought) return;
  const root = document.body.appendChild(document.createElement("div"));
  render(<Thanks of={bought} onClose={() => { render(null, root); root.remove(); }} />, root);
}
