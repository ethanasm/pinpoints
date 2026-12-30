// The parts of a list on the Flights and Trains sides.
import { WarnIcon } from "../icons.tsx";
import { hoverPlace } from "./mapview.tsx";

/** `id` is its place on the map. Without `onClick` it only says something. */
export function Row({ id, name, tag, sub, right, under, strong, onClick }: { id?: string; name: string; tag?: string; sub?: string; right?: string; under?: string; strong?: boolean; onClick?: () => void }) {
  const light = id ? { onMouseEnter: () => hoverPlace(id), onMouseLeave: () => hoverPlace(""), onBlur: () => hoverPlace("") } : {};
  const inside = (
    <>
      <span class="two"><span class="name">{name}{tag && <> <i>{tag}</i></>}</span>{sub && <span class="sub">{sub}</span>}</span>
      {(right || under) && <span class="two right"><span class={strong ? "bold" : "sub"}>{right}</span>{under && <span class="sub">{under}</span>}</span>}
    </>
  );
  return onClick ? <button type="button" class="row split" onClick={onClick} {...light}>{inside}</button> : <div class="row split flat" {...light}>{inside}</div>;
}

export const Head = ({ text, right }: { text: string; right?: string }) => <h2 class="chain"><span>{text}</span><span class="sub">{right}</span></h2>;

export const Note = ({ title, text }: { title: string; text: string }) => <div class="note" role="note"><WarnIcon /><p><b>{title}</b> {text}</p></div>;
