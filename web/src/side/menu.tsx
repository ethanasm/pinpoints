// A chip that opens a list, and the list: each picks one thing. The list hangs from its chip, or comes up from the bottom of a phone.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { fold } from "../../../shared/text.ts";
import { Dialog } from "../dialog.tsx";
import { CloseIcon, DownIcon, SearchIcon, TickIcon } from "../icons.tsx";
import { getState } from "../store.ts";

export function DropButton({ text, on, open, onClick }: { text: string; on: boolean; open: boolean; onClick: () => void }) {
  return <button type="button" class={on || open ? "opens on" : "opens"} aria-haspopup="dialog" aria-expanded={open} onClick={onClick}><span>{text}</span><DownIcon /></button>;
}

export interface Choice { key: string; name: string; count?: number; before?: ComponentChildren; off?: boolean }

export function PickMenu({ title, any, unit, find, now, choices, onChoose, onClose }: {
  title: string;
  /** The choice that takes the pick away. */
  any: string;
  /** What the numbers are. */
  unit: string;
  /** What the search in a long list says. */
  find: string;
  now: string;
  choices: Choice[];
  /** Not needed: the list finds its own chip. */
  right?: boolean;
  onChoose: (key: string) => void;
  onClose: () => void;
}) {
  const { phone } = getState();
  const [query, setQuery] = useState("");
  const asked = fold(query);
  const shown = choices.filter((c) => ` ${fold(c.name)}`.includes(` ${asked}`));
  const option = ({ key, name, count, before, off }: Choice, bold = false) => (
    <button type="button" class="option" role="radio" key={key} aria-checked={now === key} disabled={!!off && now !== key} onClick={() => onChoose(key)}>
      <span class="box round"><TickIcon /></span>{before}<span class={bold ? "name bold" : "name"}>{name}</span>{!!key && count !== undefined && <span class="sub">{count.toLocaleString("en-US")}</span>}
    </button>
  );
  return (
    <Dialog label={title} class={phone ? "menu up" : "menu"} hangs={!phone} onClose={onClose}>
      {phone && <div class="head"><h2 tabIndex={-1} autofocus>{title}</h2><button type="button" class="shut" aria-label="Close" onClick={onClose}><CloseIcon /></button></div>}
      {choices.length > 9 && <div class="field"><SearchIcon /><input type="text" autocomplete="off" spellcheck={false} aria-label={find} placeholder={find} value={query} onInput={(event) => setQuery(event.currentTarget.value)} /></div>}
      <p class="hint">{unit}</p>
      <div class="options" role="radiogroup" aria-label={title}>
        {!asked && option({ key: "", name: any, count: 0 }, true)}
        {shown.map((c) => option(c))}
        {!!asked && !shown.length && <p class="say" role="status">Nothing here called “{query.trim()}”.</p>}
      </div>
    </Dialog>
  );
}
