// Which town a station is in, from the Overture divisions around it. Pure.
import type { SpotRow } from "../../shared/trains.ts";
import { fold } from "../../shared/text.ts";
import type { Division } from "../data/geo.ts";
import { displayName } from "../data/regions.ts";

/** Regions that are one city, which the source gives as the region alone. */
const CITIES = new Set(["AT/Vienna", "BE/Brussels", "CZ/Prague", "DE/Berlin", "DE/Hamburg", "DE/Bremen", "HU/Budapest", "LV/Riga", "NO/Oslo", "KR/Seoul", "KR/Busan", "KR/Daegu", "KR/Incheon", "KR/Gwangju", "KR/Daejeon", "KR/Ulsan", "KR/Sejong"]);
/** Areas around a city that count as a place in it. */
const NOT_TOWNS = new Set(["ES/Barcelones"]);
/** A town with fewer people than this isn't named for a station that is called something else. */
const TOWN = 40_000;

const bare = (name: string) => name.replace(/^(?:Δήμος|Dimos|Ville de|Stadt|Gemeente|Comune di|Municipality of|Town of) /, "").replace(/s? (?:Kommune|kommun|Kommunn?a?|Municipality|kunta|Capital Region)$/i, "").replace(/(?:-si|-gun|-gu)$/, "");
const ENDS = /(?: (?:stasjon|station|railway station|bahnhof|hbf\.?|hauptbahnhof|hlavn[íé] n[áa]dra[žz][íi]|hl\. ?n\.|st\.?|bf|centraal|centrale|gł[óo]wn[ya]|gare|halt|amtrak station|amtrak|asema|h))+$/i;

/** A station's name as a town's: without what kind of station it is. */
export const stationTown = (name: string) => name.replace(/\s*\([^)]*\)/g, "").replace(/^(?:Estación de tren|Gare de|S\+U|S|Bahnhof) /, "").replace(/, .*$/, "").replace(/ Stn Transwa .*$/, "").replace(ENDS, "").trim();

export function townOf(names: string[], lat: number, lon: number, around: Division[], country: string): SpotRow {
  const shown = around.flatMap((d) => {
    const name = displayName(d);
    return name ? [{ d, name: bare(name.name), alias: [...new Set([...name.alias.map(bare), bare(d.name), bare(d.en ?? d.name)])], people: d.population ?? 0 }] : [];
  });
  const region = shown.find((s) => s.d.subtype === "region");
  const where = region?.name ?? "";
  const row = (town: string, alias: string[] = []): SpotRow => [Number(lat.toFixed(3)), Number(lon.toFixed(3)), town, where === town ? "" : where, country, alias.filter((a, i) => a && fold(a) !== fold(town) && alias.indexOf(a) === i && a.length < 40)];

  if (around.some((d) => /^London Borough|^City of London$|^City of Westminster$|^Royal Borough of (?:Kensington|Greenwich|Kingston)/.test(d.en ?? d.name))) return row("London");
  if (region && [region.name, ...region.alias].some((n) => CITIES.has(`${country}/${n.split(" ")[0]!.replace(/-Capital$/, "")}`))) {
    const name = [region.name, ...region.alias].map((n) => n.split(" ")[0]!.replace(/-Capital$/, "")).find((n) => CITIES.has(`${country}/${n}`))!;
    return row(name, region.alias.filter((a) => !a.includes(" ")));
  }
  const towns = shown.filter((s) => ["locality", "localadmin", "county"].includes(s.d.subtype) && !NOT_TOWNS.has(`${country}/${fold(s.name).replace(/^./, (c) => c.toUpperCase())}`));
  const said = names.map((name) => ` ${fold(name)} `);
  // The town in the station's own name, the biggest first: "Köln Hbf" is in Köln, not in its centre's district.
  const level = { locality: 2, localadmin: 1, county: 0 } as Record<string, number>;
  const named = towns.filter((s) => [s.name, ...s.alias].some((n) => fold(n).length > 1 && said.some((text) => text.includes(` ${fold(n)} `))));
  const best = named.sort((a, b) => b.people - a.people || level[b.d.subtype]! - level[a.d.subtype]!)[0];
  if (best) return row(best.name, best.alias);
  // "Connolly" says nothing, so the town around it.
  const big = towns.filter((s) => s.people >= TOWN && s.d.subtype !== "county").sort((a, b) => b.people - a.people)[0] ?? towns.find((s) => s.d.subtype === "localadmin" && s.people >= TOWN);
  return big ? row(big.name, big.alias) : row(stationTown(names[0]!));
}
