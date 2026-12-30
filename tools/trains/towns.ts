// Which town a station is in, from the Overture divisions around it. Pure.
import type { SpotRow } from "../../shared/trains.ts";
import { fold } from "../../shared/text.ts";
import type { Division } from "../data/geo.ts";
import { displayName } from "../data/regions.ts";

/** Regions that are one city, which the source gives as the region alone. */
const CITIES = new Set(["AT/Vienna", "BE/Brussels", "CZ/Prague", "DE/Berlin", "DE/Hamburg", "DE/Bremen", "HU/Budapest", "LV/Riga", "NO/Oslo", "KR/Seoul", "KR/Busan", "KR/Daegu", "KR/Incheon", "KR/Gwangju", "KR/Daejeon", "KR/Ulsan", "KR/Sejong", "UA/Kyiv"]);
/** Stations outside the city they are for, by country and part of the name. */
const FOR: [country: string, name: RegExp, town: string][] = [["AU", /^East Perth\b/, "Perth"], ["US", /^Albany-Rensselaer/, "Albany"], ["FR", /^N[iî]mes[- ]Pont/, "Nîmes"], ["DE", /^D-Flughafen/, "Düsseldorf"], ["GB", /^Haymarket$/, "Edinburgh"], ["GB", /^Deansgate$/, "Manchester"], ["GB", /^Hythe \(Essex\)/, "Colchester"], ["GB", /^University$/, "Birmingham"], ["GB", /^Meadowhall$/, "Sheffield"]];
/** British towns whose stations have the town in their names, but where the source has no such town. */
const BRITISH = /^(Ashford|Birmingham|Bristol|Burnley|Cambridge|Canterbury|Dumbarton|Exeter|Fishguard|Gainsborough|Glasgow|Grimsby|Harwich|Helensburgh|Inverness|Lincoln|London(?! Road)|Oxford|Pontefract|Port Talbot|Redcar|Retford|Smethwick|Southampton|Stourbridge|Tamworth|Telford|Warwick|Watford|Worcester|Yeovil)(?:shire Parkway)?(?= |$)/;
/** Countries whose big cities are given as counties, and how many people one has. Any smaller can be a town with villages. */
const COUNTIES = new Set(["DE", "DK", "SE", "NO", "GR"]);
const CITY = 200_000;
/** Cities the source has no English name for. */
const ENGLISH: Record<string, string> = { "SE/Göteborg": "Gothenburg", "UA/Злочів": "Zolochiv" };
/** Areas around a city that count as a place in it. */
const NOT_TOWNS = new Set(["ES/Barcelones", "DE/Stadtbezirk 6"]);
/** A town with fewer people than this isn't named for a station that is called something else. */
const TOWN = 40_000;

const bare = (name: string) => name.replace(/^(?:Δήμος|Dimos|Ville de|Stadt|Gemeente|Comune di|Municipality of|Town of) /, "").replace(/s? (?:Kommune|kommun|Kommunn?a?|Municipality|kunta|stad|Capital Region)$/i, "").replace(/(?:-si|-gun|-gu)$/, "");
const END = / (?:stasjon|station|railway|bahnhof|hbf\.?|hauptbahnhof|hlavn[íé] n[áa]dra[žz][íi]|hl\. ?n\.|st\.?|bf|centraal|centrale|centralstation|gł[óo]wn[ya]|gare|halt|amtrak auto train|amtrak|asema|h)$/i;

/** A station's name as a town's: without what kind of station it is. */
export function stationTown(name: string): string {
  let town = name.replace(/\s*\([^)]*\)/g, "").replace(/^(?:Estación de tren|Gare de|S\+U|S|Bahnhof) /, "").replace(/, .*$/, "").replace(/ Stn Transwa .*$/, "").trim();
  for (let next = ` ${town}`; END.test(next); next = ` ${town}`) town = next.replace(END, "").trim();
  return town;
}

export function townOf(names: string[], lat: number, lon: number, around: Division[], country: string): SpotRow {
  const shown = around.flatMap((d) => {
    const name = displayName(d);
    return name ? [{ d, name: bare(name.name), alias: [...new Set([...name.alias.map(bare), bare(d.name), bare(d.en ?? d.name)])], people: d.population ?? 0 }] : [];
  });
  const region = shown.find((s) => s.d.subtype === "region");
  const where = region?.name ?? "";
  const row = (own: string, others: string[] = []): SpotRow => {
    const town = ENGLISH[`${country}/${own}`] ?? own;
    const alias = [own, ...others];
    return [Number(lat.toFixed(3)), Number(lon.toFixed(3)), town, where === town ? "" : where, country, alias.filter((a, i) => a && fold(a) !== fold(town) && alias.indexOf(a) === i && a.length < 40)];
  };

  if (around.some((d) => /^London Borough|^City of London$|^City of Westminster$|^Royal Borough of (?:Kensington|Greenwich|Kingston)/.test(d.en ?? d.name))) return row("London");
  if (region && [region.name, ...region.alias].some((n) => !/oblast/i.test(n) && CITIES.has(`${country}/${n.split(" ")[0]!.replace(/-Capital$/, "")}`))) {
    const name = [region.name, ...region.alias].filter((n) => !/oblast/i.test(n)).map((n) => n.split(" ")[0]!.replace(/-Capital$/, "")).find((n) => CITIES.has(`${country}/${n}`))!;
    return row(name, region.alias.filter((a) => !a.includes(" ")));
  }
  const special = FOR.find(([code, name]) => code === country && names.some((n) => name.test(n)));
  if (special) return row(special[2]);
  const british = country === "GB" ? names.map((n) => BRITISH.exec(n)?.[1]).find(Boolean) : undefined;
  if (british) return row(british);
  const towns = shown.filter((s) => ["locality", "localadmin", "county"].includes(s.d.subtype) && !NOT_TOWNS.has(`${country}/${fold(s.name).replace(/^./, (c) => c.toUpperCase())}`));
  // Britain puts the county in brackets, "Newtown (Powys)", which isn't the town.
  const said = names.map((name) => ` ${fold(country === "GB" ? name.replace(/ \([^)]*\)/g, "") : name)} `);
  // The town in the station's own name, the biggest first: "Köln Hbf" is in Köln, not in its centre's district.
  const level = { locality: 2, localadmin: 1, county: 0 } as Record<string, number>;
  const named = towns.filter((s) => [s.name, ...s.alias].some((n) => fold(n).length > 1 && said.some((text) => text.includes(` ${fold(n)} `))));
  const best = named.sort((a, b) => b.people - a.people || level[b.d.subtype]! - level[a.d.subtype]!)[0];
  if (best) return row(best.name, best.alias);
  // "Connolly" says nothing, so the town around it.
  const city = (s: (typeof towns)[number]) => COUNTIES.has(country) && s.people >= CITY && !/kreis|region/i.test(s.d.name);
  const big = towns.filter((s) => (s.d.subtype === "county" ? city(s) : s.people >= TOWN)).sort((a, b) => b.people - a.people)[0];
  // A plain "Hauptbahnhof" is its city's, whatever that has.
  const only = names.every((n) => !stationTown(n)) ? towns.find((s) => s.d.subtype === "county") : undefined;
  if (only) return row(only.name, only.alias);
  return big ? row(big.name, big.alias) : row(stationTown(names[0]!) || names[0]!);
}
