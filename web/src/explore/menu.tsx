// Explore's four menus: hotel programs, time in the air, the month with its weather, and the rest.
import type { ComponentChildren } from "preact";
import { useRef } from "preact/hooks";
import { CHAINS } from "../../../shared/chains.ts";
import { Dialog } from "../dialog.tsx";
import { nearOf } from "../flights/net.ts";
import { count } from "../flights/words.ts";
import { CloseIcon, TickIcon } from "../icons.tsx";
import { Swatch } from "../logo.tsx";
import { PickMenu } from "../side/menu.tsx";
import { getState } from "../store.ts";
import { dryWords, MONTHS, TIMES, took, warmWords, type ExplorePage, type Know } from "./page.ts";
import { getExplore, hasPro, setExplore, tweak } from "./store.ts";
import { ALLIANCES, type View } from "./view.ts";

const onClose = () => setExplore({ menu: "" });
/** Beside what needs it, for someone without it. */
const Pro = () => (hasPro() ? null : <span class="pro">Pro</span>);

function Sheet({ title, name = "", children }: { title: string; name?: string; children: ComponentChildren }) {
  const { phone } = getState();
  return (
    <Dialog label={title} class={`menu${phone ? " up" : ""} ${name}`} hangs={!phone} onClose={onClose}>
      <div class="head"><h2 tabIndex={-1} autofocus>{title}</h2><button type="button" class="shut" aria-label="Close" onClick={onClose}><CloseIcon /></button></div>
      {children}
    </Dialog>
  );
}
const Done = ({ page }: { page: ExplorePage }) => <div class="done"><button type="button" class="solid" onClick={onClose}>See {count(page.all.length, "destination")}</button></div>;
const Option = ({ on, role, onClick, children }: { on: boolean; role: "radio" | "checkbox"; onClick: () => void; children: ComponentChildren }) => (
  <button type="button" class="option" role={role} aria-checked={on} onClick={onClick}><span class={role === "radio" ? "box round" : "box"}><TickIcon /></span>{children}</button>
);

function Programs({ know, page }: { know: Know; page: ExplorePage }) {
  const { view } = getExplore();
  const airports = new Set(page.from.flatMap((spot) => know.net.destinations(spot).map((d) => d.to)));
  const toggle = (id: View["chains"][number]) => tweak({ chains: view.chains.includes(id) ? view.chains.filter((c) => c !== id) : CHAINS.map((c) => c.id).filter((c) => c === id || view.chains.includes(c)) });
  return (
    <Sheet title="Hotel programs">
      <p class="hint">Places with any of these within 40 miles of the airport. {!hasPro() && "One is free, and several together are part of Pro."}</p>
      <div class="options" role="group" aria-label="Hotel programs">
        <Option role="checkbox" on={!view.chains.length} onClick={() => tweak({ chains: [] })}><span class="name bold">Any hotel program</span></Option>
        {CHAINS.map((c) => <Option key={c.id} role="checkbox" on={view.chains.includes(c.id)} onClick={() => toggle(c.id)}><Swatch chain={c.id} /><span class="name">{c.name}</span>{view.chains.length > 0 && !view.chains.includes(c.id) && <Pro />}<span class="sub">{[...airports].filter((a) => nearOf(a, c.id)).length.toLocaleString("en-US")}</span></Option>)}
      </div>
      <Done page={page} />
    </Sheet>
  );
}

const STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 };
function Month({ know, page }: { know: Know; page: ExplorePage }) {
  const { view, unit } = getExplore();
  const grid = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent) => {
    const cells = [...grid.current!.querySelectorAll("button")];
    const at = cells.indexOf(document.activeElement as HTMLButtonElement);
    const to = event.key === "Home" ? 0 : event.key === "End" ? 11 : at + (STEP[event.key] ?? 0);
    if (at < 0 || to === at || !cells[to]) return;
    event.preventDefault();
    cells[to]!.focus();
  };
  const now = view.month || 1;
  return (
    <Sheet title={view.month ? `Typical ${MONTHS[view.month - 1]} weather` : "Any month"} name="month">
      <div class="about-month"><p class="sub">Averages of {know.climate.years?.join("–")} from <a href="https://meteostat.net/">Meteostat</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>), not a forecast</p>{!!view.month && <button type="button" class="text" onClick={() => tweak({ month: 0, warm: false, dry: false })}>Any month</button>}</div>
      <div class="months" role="group" aria-label="Month" ref={grid} onKeyDown={onKeyDown}>
        {MONTHS.map((name, i) => <button type="button" key={name} aria-pressed={view.month === i + 1} aria-label={name} tabIndex={now === i + 1 ? 0 : -1} onClick={() => tweak({ month: i + 1, to: view.to })}>{name.slice(0, 3)}</button>)}
      </div>
      <div class="options" role="group" aria-label="Weather">
        {(["warm", "dry"] as const).map((key) => <Option key={key} role="checkbox" on={view[key]} onClick={() => tweak({ [key]: !view[key], month: view.month || new Date().getMonth() + 1 })}><span class="name">{key === "warm" ? warmWords(unit) : dryWords(unit)}</span><Pro /></Option>)}
      </div>
      <div class="pick unit" role="group" aria-label="Units">{(["F", "C"] as const).map((u) => <button type="button" key={u} aria-pressed={unit === u} aria-label={u === "F" ? "Fahrenheit and inches" : "Celsius and millimeters"} onClick={() => setExplore({ unit: u })}>°{u}</button>)}</div>
      <Done page={page} />
    </Sheet>
  );
}

function More({ know, page }: { know: Know; page: ExplorePage }) {
  const { view } = getExplore();
  const airlines = new Map<string, { name: string; n: number }>();
  for (const spot of page.from) for (const { airline, places } of know.net.airlinesFrom(spot)) airlines.set(airline.code, { name: airline.name, n: Math.max(places, airlines.get(airline.code)?.n ?? 0) });
  return (
    <Sheet title="More filters">
      <div class="options">
        {know.extra.alliances && (
          <div role="radiogroup" aria-label="Airline alliance">
            <h3>Airline alliance <Pro /></h3>
            <Option role="radio" on={!view.alliance} onClick={() => tweak({ alliance: "" })}><span class="name">Any alliance</span></Option>
            {ALLIANCES.map(([id, name]) => <Option key={id} role="radio" on={view.alliance === id} onClick={() => tweak({ alliance: id })}><span class="name">{name}</span></Option>)}
          </div>
        )}
        <div role="radiogroup" aria-label="Airline">
          <h3>Airline</h3>
          <Option role="radio" on={!view.airline} onClick={() => tweak({ airline: "" })}><span class="name">Any airline</span></Option>
          {[...airlines].sort((a, b) => b[1].n - a[1].n).map(([code, { name, n }]) => <Option key={code} role="radio" on={view.airline === code} onClick={() => tweak({ airline: code })}><span class="name">{name}</span><span class="sub">{n.toLocaleString("en-US")}</span></Option>)}
        </div>
      </div>
      <Done page={page} />
    </Sheet>
  );
}

export function ExploreMenu({ know, page }: { know: Know; page: ExplorePage }) {
  const { menu, view } = getExplore();
  if (menu === "chain") return <Programs know={know} page={page} />;
  if (menu === "month") return <Month know={know} page={page} />;
  if (menu === "more") return <More know={know} page={page} />;
  return (
    <PickMenu title="Longest flight" any="Any flight time" find="" now={view.most ? String(view.most) : ""} choices={[...new Set([...TIMES, ...(view.most ? [view.most] : [])])].sort((a, b) => a - b).map((m) => ({ key: String(m), name: `${took(m)} or less` }))} onClose={onClose}
      onChoose={(key) => { tweak({ most: Number(key) }); onClose(); }} unit={`Usual time in the air${page.from.length > 1 ? ", for each of you" : ""}.${hasPro() ? "" : " Part of Pro."}`} />
  );
}
