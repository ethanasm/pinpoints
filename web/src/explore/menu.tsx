// Explore's four menus: hotel programs, time in the air, the month with its weather, and the rest.
import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { CHAINS } from "../../../shared/chains.ts";
import { Dialog } from "../dialog.tsx";
import { count } from "../flights/words.ts";
import { BackIcon, CloseIcon, NextIcon, TickIcon } from "../icons.tsx";
import { Swatch } from "../logo.tsx";
import { PickMenu } from "../side/menu.tsx";
import { getState } from "../store.ts";
import { anyOf, dryWords, MONTHS, plainView, TIMES, took, warmWords, withProgram, type ExplorePage, type Know } from "./page.ts";
import { getExplore, pro, setExplore, tweak, type ExploreState } from "./store.ts";
import { ALLIANCES, type View } from "./view.ts";

const onClose = () => setExplore({ menu: "" });
/** The filter someone comes back from, on a phone, so that the focus goes back to it. */
let lately: ExploreState["menu"] = "";
/** Beside what needs it, for someone without it. */
const Pro = () => (pro().pro ? null : <span class="pro">Pro</span>);

function Sheet({ title, name = "", children }: { title: string; name?: string; children: ComponentChildren }) {
  const { phone } = getState();
  const { menu } = getExplore();
  return (
    <Dialog label={title} class={`menu${phone ? " up" : ""} ${name}`} hangs={!phone} onClose={onClose}>
      <div class="head">{phone && menu !== "all" && <button type="button" class="shut before" aria-label="All filters" onClick={() => { lately = menu; setExplore({ menu: "all" }); }}><BackIcon /></button>}<h2 tabIndex={-1} autofocus={!lately || menu !== "all"}>{title}</h2><button type="button" class="shut" aria-label="Close" onClick={onClose}><CloseIcon /></button></div>
      {children}
    </Dialog>
  );
}
const Done = ({ page }: { page: ExplorePage }) => <div class="done"><button type="button" class="solid" onClick={onClose}>See {page.more ? `${page.shown.length} of ` : ""}{count(page.all.length, "destination")}</button></div>;
const Option = ({ on, role, onClick, children }: { on: boolean; role: "radio" | "checkbox"; onClick: () => void; children: ComponentChildren }) => (
  <button type="button" class="option" role={role} aria-checked={on} onClick={onClick}><span class={role === "radio" ? "box round" : "box"}><TickIcon /></span>{children}</button>
);

function Programs({ know, page }: { know: Know; page: ExplorePage }) {
  const { view } = getExplore();
  const toggle = (id: View["chains"][number]) => tweak({ chains: view.chains.includes(id) ? view.chains.filter((c) => c !== id) : CHAINS.map((c) => c.id).filter((c) => c === id || view.chains.includes(c)) });
  return (
    <Sheet title="Hotel programs">
      <p class="hint">Places with any of these within 40 miles of the airport. The numbers are for each alone. {!pro().pro && "One is free, and several together are part of Pro."}</p>
      <div class="options" role="group" aria-label="Hotel programs">
        <Option role="checkbox" on={!view.chains.length} onClick={() => tweak({ chains: [] })}><span class="name bold">Any hotel program</span></Option>
        {CHAINS.map((c) => <Option key={c.id} role="checkbox" on={view.chains.includes(c.id)} onClick={() => toggle(c.id)}><Swatch chain={c.id} /><span class="name">{c.name}</span>{view.chains.length > 0 && !view.chains.includes(c.id) && <Pro />}<span class="sub">{withProgram(know, view, c.id).toLocaleString("en-US")}</span></Option>)}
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
    <Sheet title={view.month ? `Typical ${MONTHS[view.month - 1]} weather` : "Typical weather"} name="month">
      <div class="about-month"><p class="sub">Averages of {know.climate.years?.join("–")} from <a href="https://meteostat.net/">Meteostat</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>), not a forecast</p><button type="button" class="text" aria-pressed={!view.month} onClick={() => tweak({ month: 0, warm: false, dry: false })}>Any month</button></div>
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

const times = (view: View) => [...new Set([...TIMES, ...(view.most ? [view.most] : [])])].sort((a, b) => a - b);
const aboutTime = (page: ExplorePage) => `Usual time in the air${page.from.length > 1 ? ", for each of you" : ""}.${pro().pro ? "" : " Part of Pro."}`;
/** On a phone it stays open like the others, with what it gives at the foot. */
function Time({ page }: { page: ExplorePage }) {
  const { view } = getExplore();
  return (
    <Sheet title="Longest flight">
      <p class="hint">{aboutTime(page)}</p>
      <div class="options" role="radiogroup" aria-label="Longest flight">
        {[0, ...times(view)].map((m) => <Option key={m} role="radio" on={view.most === m} onClick={() => tweak({ most: m })}><span class={m ? "name" : "name bold"}>{m ? `${took(m)} or less` : "Any flight time"}</span></Option>)}
      </div>
      <Done page={page} />
    </Sheet>
  );
}

/** A phone's way to every filter, each with what it is set to. */
function All({ know, page }: { know: Know; page: ExplorePage }) {
  useEffect(() => () => { lately = ""; }, []);
  const { view } = getExplore();
  const airline = know.net.airlines.get(view.airline)?.name;
  const alliance = know.extra.alliances && ALLIANCES.find(([id]) => id === view.alliance)?.[1];
  const rows: [ExploreState["menu"], string, string, boolean][] = [["chain", "Hotel programs", view.chains.length ? anyOf(view) : "Any", view.chains.length > 0]];
  if (know.extra.times) rows.push(["time", "Flight time", view.most ? `${took(view.most)} or less` : "Any", !!view.most]);
  if (know.climate.there) rows.push(["month", "Typical weather", view.month ? [MONTHS[view.month - 1], view.warm && "warm", view.dry && "dry"].filter(Boolean).join(", ") : "Any month", !!view.month]);
  rows.push(["more", know.extra.alliances ? "Airline and alliance" : "Airline", [airline, alliance].filter(Boolean).join(", ") || "Any", !!(airline || alliance)]);
  return (
    <Sheet title="Filters">
      <div class="options each">
        {rows.map(([menu, name, now, on]) => <button type="button" key={menu} class="option" autofocus={lately === menu} onClick={() => setExplore({ menu })}><span class="name">{name}</span><span class={on ? "sub on" : "sub"}>{now}</span><NextIcon /></button>)}
      </div>
      <div class="both"><button type="button" class="quiet" aria-disabled={!page.on || undefined} onClick={() => { if (page.on) tweak(plainView(view)); }}>Clear all</button><Done page={page} /></div>
    </Sheet>
  );
}

export function ExploreMenu({ know, page }: { know: Know; page: ExplorePage }) {
  const { menu, view } = getExplore();
  if (menu === "chain") return <Programs know={know} page={page} />;
  if (menu === "month") return <Month know={know} page={page} />;
  if (menu === "more") return <More know={know} page={page} />;
  if (menu === "all") return <All know={know} page={page} />;
  if (getState().phone) return <Time page={page} />;
  return (
    <PickMenu title="Longest flight" any="Any flight time" find="" now={view.most ? String(view.most) : ""} choices={times(view).map((m) => ({ key: String(m), name: `${took(m)} or less` }))} onClose={onClose}
      onChoose={(key) => { tweak({ most: Number(key) }); onClose(); }} unit={aboutTime(page)} />
  );
}
