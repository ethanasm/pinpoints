// The button that saves what is on show, and what is said when that didn't work. Only where Saved is on (tools/site/next.ts).
import { FullHeartIcon, HeartIcon } from "../icons.tsx";
import { has, type Item } from "../saved.ts";
import { kept, press, unkept } from "./store.ts";

/** One taken from the list comes with when it was saved, so that it goes back to its place. */
export function Heart({ item }: { item: Item & { when?: number } }) {
  const on = has(kept().list(), item.at);
  return <button type="button" class="round heart" aria-pressed={on} aria-label={on ? `Remove ${item.name} from Saved` : `Save ${item.name}`} onClick={() => press(item, on)}>{on ? <FullHeartIcon /> : <HeartIcon />}</button>;
}

/** Always there, because a screen reader only says what changes in something it already knows. */
export const Unkept = () => <p class="unkept" role="status">{unkept()}</p>;
