// The timetables the train data is built from, and which of their trains are long-distance. Kept by hand.
//
// Distance alone can't tell: it finds 6% of Belgium's intercity trains. So each railway's own kinds of
// train are listed here. NOTICE.md has each source's terms.

import type { Timetable } from "./gtfs.ts";
import { repairAmtrak, repairItalo } from "./repair.ts";

/** A train as it stands in a feed, for deciding whether to keep it and what to call it. */
export interface Raw {
  agency: string;
  type: number;
  short: string;
  long: string;
  number: string;
  km: number;
  stops: number;
  /** The first stop's id. SNCF puts the kind of train in it. */
  first: string;
  /** The names of the first and last stops. */
  ends: [string, string];
}

export interface Feed {
  id: string;
  country: string;
  url: string | (() => Promise<string>);
  /** The folder in the archive that holds the feed, or an archive inside the archive. */
  inside?: string;
  headers?: () => Record<string, string>;
  license: string;
  source: string;
  /** The kind of train, or undefined to leave it out. */
  kind: (t: Raw) => string | undefined;
  /** What to call the railway, when its own name in the feed won't do. */
  railway?: (t: Raw, kind: string) => string;
  /** A file that nobody rebuilds. Its date is shown, and it isn't hidden for being old. */
  dated?: boolean;
  /** Its shapes are the railway its trains really take, so the map's lines keep to them. Italy's, say, are a guess that keeps fast trains off the fast line. */
  paths?: boolean;
  repair?: (t: Timetable) => Timetable;
}

const CC_BY = "CC BY 4.0, https://creativecommons.org/licenses/by/4.0/";
const CC0 = "CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/";
const OUVERTE = "Licence Ouverte 2.0, https://www.etalab.gouv.fr/licence-ouverte-open-licence/";
const ODBL = "ODbL 1.0, https://opendatacommons.org/licenses/odbl/1-0/";
const NONE = "No license stated by the source";

const json = async (url: string, init?: RequestInit) => {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${response.status} from ${url}`);
  return (await response.json()) as any;
};

/** Railways as people know them, by how their names start in the feeds. */
const NAMES: [RegExp, string][] = [
  [/^DB |^Deutsche Bahn/i, "Deutsche Bahn"],
  [/^ÖBB|^Österreichische/i, "ÖBB"],
  [/^SBB|^Schweizerische Bundes/i, "SBB"],
  [/^Rhätische/i, "Rhaetian Railway"],
  [/^Schweizerische Südost/i, "SOB"],
  [/^BLS/i, "BLS"],
  [/^PKP Intercity/i, "PKP Intercity"],
  [/^Łódzka/i, "ŁKA"],
  [/^SNCF|^Société Nationale des Chemins de fer Fran/i, "SNCF"],
  [/^LEO Express/i, "Leo Express"],
  [/^RegioJet/i, "RegioJet"],
  [/^(?:České dráhy|Ceske Drahy)/i, "České dráhy"],
  [/^ARRIVA vlaky/i, "Arriva"],
  [/^GW Train/i, "GW Train"],
  [/^Die Länderbahn/i, "Länderbahn"],
  [/^Železničná spoločnosť Slovensko/i, "ZSSK"],
  [/^Train Charter Services/i, "Train Charter Services"],
  [/^MAV|^MÁV/i, "MÁV"],
  [/^Dänische Staats|^DSB/i, "DSB"],
  [/^HZ/i, "HŽPP"],
  [/^WESTbahn/i, "WESTbahn"],
  [/^Flixtrain/i, "FlixTrain"],
  [/^EUROSTAR/i, "Eurostar"],
  [/^RENFE/i, "Renfe"],
  [/^TRENITALIA/i, "Trenitalia"],
  [/^Italo/i, "Italo"],
  [/^(?:Nederlandse Spoorwegen|NS\b)/i, "NS"],
  [/^NMBS/i, "SNCB"],
  [/^Chemins de Fer Lux/i, "CFL"],
  [/^Iarnród/i, "Irish Rail"],
  [/^Go-Ahead Norge/i, "Go-Ahead"],
  [/^VIA Rail/i, "VIA Rail"],
  [/^ELRON/i, "Elron"],
  [/^코레일/, "Korail"],
  [/^NSW TrainLink|^Intercity Train/i, "NSW TrainLink"],
];
export const railwayName = (agency: string) => NAMES.find(([start]) => start.test(agency))?.[1] ?? agency.trim();

/** Europe's timetable year starts on the second Saturday night of December before it. */
export const timetableYear = (day: string) => {
  const year = Number(day.slice(0, 4));
  const first = new Date(Date.UTC(year, 11, 1)).getUTCDay();
  return day > `${year}-12-${String(((6 - first + 7) % 7) + 8).padStart(2, "0")}` ? year + 1 : year;
};

/** Greek stations with no English name, letter by letter. */
export function latin(name: string): string {
  if (!/\p{Script=Greek}/u.test(name)) return name;
  const plain = name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ς/g, "σ").replace(/ου/g, "ou").replace(/αυ(?=[θκξπσφχψ])/g, "af").replace(/αυ/g, "av").replace(/ευ(?=[θκξπσφχψ])/g, "ef").replace(/ευ/g, "ev").replace(/(^|\s)μπ/g, "$1b").replace(/γγ/g, "ng");
  return plain.replace(/\p{Script=Greek}/gu, (c) => GREEK[c] ?? c).replace(/(^|[\s(/-])(\p{L})/gu, (_, before: string, c: string) => before + c.toUpperCase());
}
const GREEK: Record<string, string> = { α: "a", β: "v", γ: "g", δ: "d", ε: "e", ζ: "z", η: "i", θ: "th", ι: "i", κ: "k", λ: "l", μ: "m", ν: "n", ξ: "x", ο: "o", π: "p", ρ: "r", σ: "s", τ: "t", υ: "y", φ: "f", χ: "ch", ψ: "ps", ω: "o" };

const letters = (text: string) => /^[^\d\s]+/.exec(text.trim())?.[0] ?? "";
const oneOf = (list: string) => { const set = new Set(list.split(" ")); return (kind: string) => (set.has(kind) ? kind : undefined); };

const german = oneOf("ICE IC EC ECE RJ RJX NJ EN LEO FLX WS ES IR D");
const swiss = oneOf("IC IR EC ICE ECE TGV RJX RJ NJ EN PE");
const scenic: Record<string, string> = { GEX: "Glacier Express", BEX: "Bernina Express", GPX: "GoldenPass Express" };
const italian: Record<string, string> = { FR: "Frecciarossa", FA: "Frecciargento", FB: "Frecciabianca", IC: "Intercity", ICN: "Intercity Notte", EC: "EC", EN: "EN" };
const french: Record<string, string> = { "TGV INOUI": "TGV INOUI", OUIGO: "Ouigo", INTERCITES: "Intercités", "INTERCITES de nuit": "Intercités de Nuit", Lyria: "TGV Lyria", ICE: "ICE" };
const korean: Record<string, string> = { "KTX-산천": "KTX", KTX: "KTX", "KTX-이음": "KTX", "KTX-청룡": "KTX", SRT: "KTX", "ITX-마음": "ITX", "ITX-새마을": "ITX", "ITX-청춘": "ITX", 새마을: "Saemaeul", 무궁화: "Mugunghwa", 누리로: "Nuriro" };
const czech = (kind: string) => oneOf("R EX RJ RJX IC EC SC EN LE LEO NJ ES ICE")(kind)?.replace("EX", "Ex");
/** Polish and Czech trains carry their kind in the number, in any case. */
const upper = (text: string) => letters(text).toUpperCase();
const rail = (t: Raw) => t.type === 2 || (t.type >= 100 && t.type <= 117);

export const FEEDS: Feed[] = [
  {
    id: "de", country: "DE", url: "https://download.gtfs.de/germany/fv_free/latest.zip", license: CC_BY, source: "GTFS for Germany, gtfs.de, from DELFI e.V.",
    // "Sylt" is the car shuttle, and a few SBB rows are Swiss trains far from Germany that Switzerland's file has.
    // Lines 82 to 84 are the TGVs to Paris and Marseille, and 90 is the Railjet between Munich and Vienna.
    kind: (t) => { const k = letters(t.short); return /^8[234]$/.test(t.short) || k === "TGD" ? "TGV" : t.short === "90" ? "RJX" : k === "THA" || /eurostar/i.test(t.agency) ? "Eurostar" : k ? german(k) : /flix/i.test(t.agency) ? "FLX" : undefined; },
  },
  {
    id: "fr", country: "FR", url: "https://www.data.gouv.fr/api/1/datasets/r/9ae758ec-cd7a-40cd-a890-bb3963224942", license: ODBL, source: "SNCF Voyageurs, transport.data.gouv.fr",
    kind: (t) => french[/OCE(.*)-\d+$/.exec(t.first)?.[1] ?? ""],
    railway: (_, kind) => (kind === "TGV Lyria" ? "TGV Lyria" : kind === "ICE" ? "Deutsche Bahn" : "SNCF"),
  },
  { id: "eurostar", country: "FR", url: "https://www.data.gouv.fr/api/1/datasets/r/bfd97acd-63f3-4ea4-bfe8-70e4c7fd8d13", license: OUVERTE, source: "Eurostar, transport.data.gouv.fr", kind: (t) => (rail(t) ? "Eurostar" : undefined) },
  { id: "trenitalia-fr", country: "FR", url: "https://www.data.gouv.fr/api/1/datasets/r/bdecea2c-ebc9-4f22-812d-927e4a2e4bad", license: OUVERTE, source: "Trenitalia France, transport.data.gouv.fr", kind: () => "Frecciarossa" },
  { id: "renfe-fr", country: "FR", url: "https://www.data.gouv.fr/api/1/datasets/r/eae0fa46-087a-4018-ada9-d8add124e635", license: OUVERTE, source: "Renfe, transport.data.gouv.fr", kind: () => "AVE" },
  {
    id: "ch", country: "CH", url: () => Promise.resolve(`https://data.opentransportdata.swiss/de/dataset/timetable-${timetableYear(new Date().toISOString().slice(0, 10))}-gtfs2020/permalink`), license: "Terms of use of the open data platform mobility Switzerland, https://opentransportdata.swiss/en/terms-of-use/", source: "https://opentransportdata.swiss",
    kind: (t) => (t.type === 101 || t.type === 102 || t.type === 103 || t.type === 105 ? swiss(letters(t.short)) : t.type === 107 ? scenic[letters(t.short)] : undefined),
    railway: (t, kind) => (kind === "TGV" ? "TGV Lyria" : railwayName(t.agency)),
  },
  { id: "nl", paths: true, country: "NL", url: "https://gtfs.openov.nl/gtfs-rt/gtfs-openov-nl.zip", license: CC0, source: "OpenOV, https://gtfs.openov.nl", kind: (t) => { const k = letters(t.short); return !rail(t) ? undefined : k === "ICD" ? "Intercity Direct" : k === "IC" ? "Intercity" : oneOf("ICE NJ EST ES EC")(k)?.replace("EST", "Eurostar"); } },
  { id: "be", country: "BE", url: "https://sncb-opendata.hafas.de/gtfs/static/c21ac6758dd25af84cca5b707f3cb3de", license: CC_BY, source: "SNCB/NMBS, Belgian Mobility Company", kind: (t) => oneOf("IC EC NJ OTC ICE EST")(letters(t.short))?.replace("EST", "Eurostar").replace("OTC", "IC") },
  {
    id: "lu", country: "LU", license: CC_BY, source: "Administration des transports publics, https://data.public.lu",
    url: async () => {
      const { resources } = await json("https://data.public.lu/api/1/datasets/horaires-et-arrets-des-transport-publics-gtfs/");
      return resources.sort((a: any, b: any) => (a.last_modified < b.last_modified ? 1 : -1))[0].url as string;
    },
    kind: (t) => (rail(t) ? oneOf("IC TGV")(t.short) : undefined),
    railway: (t, kind) => (kind === "TGV" ? "SNCF" : railwayName(t.agency)),
  },
  { id: "es", country: "ES", url: "https://ssl.renfe.com/gtransit/Fichero_AV_LD/google_transit.zip", license: CC_BY, source: "Renfe, https://data.renfe.com", kind: (t) => ({ AVE: "AVE", "AVE Euromed": "Euromed", AVANT: "Avant", "AVANT EXP": "Avant", AVLO: "Avlo", Intercity: "Intercity", ALVIA: "Alvia", Alvia: "Alvia" })[t.short.trim()] },
  { id: "it", country: "IT", url: "https://raw.githubusercontent.com/deryclem/trenitalia-gtfs/refs/heads/main/gtfs-trenitalia.zip", license: "CC BY 4.0 for the conversion. No license stated by the national access point", source: "Trenitalia, from Italy's national access point (CCISS), converted by deryclem", kind: (t) => italian[t.short.split("_").at(-1)!] },
  { id: "italo", country: "IT", url: "https://raw.githubusercontent.com/deryclem/italo-gtfs/refs/heads/main/gtfs-italo.zip", license: "CC BY 4.0 for the conversion. No license stated by the national access point", source: "Italo, from Italy's national access point (CCISS), converted by deryclem", kind: () => "Italo", repair: repairItalo },
  { id: "dk", country: "DK", url: "https://www.rejseplanen.info/labs/GTFS.zip", license: CC_BY, source: "Rejseplanen, https://www.rejseplanen.dk", kind: (t) => (rail(t) ? ({ IC: "InterCity", ICL: "InterCityLyn", IL: "InterCityLyn", LYN: "InterCityLyn", EC: "EC", ICE: "ICE", X2: "SJ", SJ: "SJ" })[letters(t.short)] : undefined) },
  {
    id: "no", country: "NO", url: "https://storage.googleapis.com/marduk-production/outbound/gtfs/rb_norway-aggregated-gtfs.zip", license: "Norwegian Licence for Open Government Data, https://data.norge.no/nlod/en/2.0", source: "Entur, https://entur.no",
    // FLY is the airport express. Long regional lines (RE) are the main trains between towns there.
    kind: (t) => (!rail(t) || letters(t.short) === "FLY" ? undefined : t.type === 102 || t.type === 105 ? "Long-distance" : /^(?:F|RE)\d/.test(t.short) ? (t.short.startsWith("F") ? "Long-distance" : "Regional express") : undefined),
  },
  { id: "fi", country: "FI", url: "https://rata.digitraffic.fi/api/v1/trains/gtfs-passenger-stops.zip", license: CC_BY, source: "Fintraffic, https://www.digitraffic.fi", kind: (t) => (t.type === 102 || t.type === 103 || t.type === 105 ? ({ S: "Pendolino", IC: "InterCity", PYO: "Night train", HDM: "Railcar", H: "Railcar" })[letters(t.short)] : undefined) },
  { id: "ie", country: "IE", url: "https://www.transportforireland.ie/transitData/Data/GTFS_Irish_Rail.zip", license: CC_BY, source: "National Transport Authority, https://www.transportforireland.ie", kind: (t) => (rail(t) && t.km >= 100 ? (/belfast/i.test(t.long) ? "Enterprise" : "InterCity") : undefined) },
  { id: "cz", paths: true, country: "CZ", url: "https://motis.obehy.cz/get-feeds/cz-czptt-gtfs.zip", license: `${CC0} Station positions © OpenStreetMap contributors`, source: "Oběhy, https://obehy.cz, from Správa železnic's timetable", kind: (t) => (t.type === 101 || t.type === 102 || t.type === 103 || t.type === 105 ? czech(upper(t.number || t.short)) : undefined) },
  {
    id: "sk", country: "SK", license: "CC BY, https://creativecommons.org/licenses/by/4.0/", source: "Železnice Slovenskej republiky, https://data.slovensko.sk",
    url: async () => (await json("https://data.slovensko.sk/datasets/search", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ language: "sk", page: 1, pageSize: 1, filters: { id: ["ebeeedf1-aca2-451a-bdc0-35d536714888"] }, requiredFacets: [] }) })).items[0].distributions[0].downloadUrl as string,
    kind: (t) => (t.type >= 100 && t.type <= 105 ? czech(upper(t.short)) : undefined),
  },
  { id: "pl", paths: true, country: "PL", url: "https://gtfs.kasznia.net/static/polish-trains.zip", license: CC_BY, source: "PKP Polskie Linie Kolejowe, converted by kasznia.net", kind: (t) => (t.type === 101 || t.type === 102 || t.type === 105 ? ({ IC: "IC", EIC: "EIC", EIP: "EIP", TLK: "TLK", MP: "International", LEO: "Leo Express", RJ: "RegioJet", ŁS: "ŁKA Sprinter", EC: "EC", EN: "EN" })[letters(t.short)] : undefined) },
  { id: "ee", country: "EE", url: "https://eu-gtfs.remix.com/elron.zip", license: CC0, source: "Elron, https://elron.ee", kind: (t) => (rail(t) && t.km >= 100 ? (/^E\d/.test(t.short) ? "Express" : "Elron") : undefined) },
  { id: "lv", country: "LV", url: "https://gsvalbe.id.lv/pieturas/dati/latvia.zip", license: CC0, source: "pieturas.lv, by Gustavs Svalbe", kind: (t) => (rail(t) && t.km >= 100 ? "Vivi" : undefined) },
  {
    id: "us", paths: true, country: "US", url: "https://content.amtrak.com/content/gtfs/GTFS.zip", license: "No license needed to use it to Amtrak's benefit, by Amtrak's reply to a records request, https://community.openstreetmap.org/t/gtfs-data-for-amtrak-us/98342", source: "Amtrak", repair: repairAmtrak,
    kind: (t) => (rail(t) && /^(?:Amtrak|Via Rail)/i.test(t.agency) ? t.long.trim() || "Amtrak" : undefined),
  },
  { id: "brightline", country: "US", url: "https://feed.gobrightline.com/bl_gtfs.zip", license: NONE, source: "Brightline, https://www.gobrightline.com", kind: (t) => (rail(t) ? "Brightline" : undefined) },
  { id: "ca", paths: true, country: "CA", url: "https://www.viarail.ca/sites/all/files/gtfs/viarail.zip", license: "Open Government Licence - Canada, https://open.canada.ca/en/open-government-licence-canada", source: "VIA Rail Canada", kind: (t) => (rail(t) ? "VIA Rail" : undefined) },
  {
    id: "vic", country: "AU", url: "https://opendata.transport.vic.gov.au/dataset/3f4e292e-7f8a-4ffe-831f-1953be0fe448/resource/8af7737c-5c9e-4022-aa98-911aa04370a7/download/gtfs.zip", inside: "1/google_transit.zip", license: CC_BY, source: "Transport Victoria, https://opendata.transport.vic.gov.au",
    kind: (t) => (rail(t) && t.km >= 100 ? "V/Line" : undefined), railway: () => "V/Line",
  },
  { id: "overland", country: "AU", url: "https://opendata.transport.vic.gov.au/dataset/3f4e292e-7f8a-4ffe-831f-1953be0fe448/resource/8af7737c-5c9e-4022-aa98-911aa04370a7/download/gtfs.zip", inside: "10/google_transit.zip", license: CC_BY, source: "Transport Victoria, https://opendata.transport.vic.gov.au", kind: (t) => (rail(t) ? "The Overland" : undefined), railway: () => "Journey Beyond" },
  {
    id: "nsw", country: "AU", url: "https://api.transport.nsw.gov.au/v1/gtfs/schedule/nswtrains", headers: () => ({ authorization: `apikey ${secret("TFNSW_API_KEY")}` }), license: CC_BY, source: "Transport for NSW, https://opendata.transport.nsw.gov.au",
    // Trains to the Blue Mountains, the Hunter and the Highlands are Sydney's outer suburban ones.
    kind: (t) => (rail(t) && t.km >= 100 && t.km / Math.max(1, t.stops - 1) >= 15 && /TrainLink/i.test(t.agency) ? "NSW TrainLink" : undefined),
  },
  { id: "wa", country: "AU", url: "https://www.transperth.wa.gov.au/TimetablePDFs/GoogleTransit/Production/google_transit.zip", license: "Transperth's terms, https://www.transperth.wa.gov.au/About/Spatial-Data-Access", source: "Public Transport Authority of Western Australia. This data is free from https://www.transperth.wa.gov.au", kind: (t) => (rail(t) && /transwa/i.test(t.agency) && t.km >= 100 ? t.long || t.short : undefined) },
  { id: "kr", country: "KR", url: "https://mkuran.pl/gtfs/korail.zip", license: CC_BY, source: "Korail, converted by Mikołaj Kuranowski, https://mkuran.pl/gtfs", kind: (t) => (t.km >= 100 ? korean[t.short.trim()] : undefined), dated: true },
  {
    id: "gr", country: "GR", url: "https://jbb.ghsq.de/gtfs/gr-hellenic-train.gtfs.zip", license: NONE, source: "Hellenic Train, converted by jbb.ghsq.de",
    // The Athens suburban line to Kiato is long enough to pass for a real one, but isn't.
    kind: (t) => (rail(t) && t.km >= 100 && !t.ends.includes("Κιάτο") ? (t.type === 102 ? "InterCity" : "Regional") : undefined),
  },
];

export function secret(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} isn't set`);
  return value;
}
