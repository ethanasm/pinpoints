// The brand names the site shows, and how to work one out when a source leaves it blank.
import type { ChainId } from "../../shared/chains.ts";

type Scraped = Exclude<ChainId, "fourseasons" | "rosewood" | "auberge" | "onehotels">;

/** Source name to the name on the site. Names that are already right are not listed. */
const RENAME: Record<Scraped, Record<string, string>> = {
  marriott: {
    "Fairfield Inn": "Fairfield",
    "Edition Hotels": "EDITION",
    "Bulgari Hotels": "Bvlgari",
    "AC Hotel": "AC Hotels",
    "Marriott": "Marriott Hotels",
    "Four Points Express": "Four Points Flex",
    "Marriott Beach Apartments": "Apartments by Marriott Bonvoy",
    "Protea Hotel": "Protea Hotels",
    "Renaissance": "Renaissance Hotels",
  },
  hilton: {
    "Hilton": "Hilton Hotels & Resorts",
    "Spark by Hilton": "Spark",
    "LXR": "LXR Hotels & Resorts",
    "Small Luxury Hotels of the World": "Small Luxury Hotels",
  },
  hyatt: {
    "The Unbound Collection by Hyatt": "The Unbound Collection",
    "Destination by Hyatt": "Destination",
    "Unscripted by Hyatt": "Unscripted",
    "Caption by Hyatt": "Caption",
    "JdV by Hyatt": "JdV",
    "Hyatt Hotels": "Hyatt",
    "Hyatt Partners": "Other Hyatt partners",
    "Me and All Hotels": "Me and All",
    "Dream Hotels": "Dream",
    "Thompson Hotels": "Thompson",
    "Bahia Principe Hotels & Resorts": "Bahia Principe",
    "Alua Hotels & Resorts": "Alua",
    "Breathless Resorts & Spas": "Breathless",
    "The StandardX": "The Standard",
    "Bunkhouse Hotels": "Bunkhouse",
  },
  ihg: {
    "Garner Hotels": "Garner",
    "avid Hotel": "avid",
    "EVEN Hotels": "EVEN",
    "Army Hotels": "IHG Army Hotels",
  },
  accor: {
    "Ibis": "ibis",
    "Ibis Styles": "ibis Styles",
    "Ibis Budget": "ibis budget",
    "Rixos Hotels": "Rixos",
    "Mantra Hotels": "Mantra",
    "Peppers Hotels": "Peppers",
    "BreakFree Hotels": "BreakFree",
    "25hours Hotels": "25hours",
    "Mondrian Hotel": "Mondrian",
    "21c Museum Hotels": "21c Museum Hotel",
  },
  wyndham: {
    "La Quinta Inn": "La Quinta",
    "Trademark Collection": "Trademark",
    "Hawthorn Suites": "Hawthorn",
    "Wyndham": "Wyndham Hotels & Resorts",
    "Wyndham Vacation Clubs": "Wyndham vacation clubs",
    "Dolce Hotels and Resorts": "Dolce",
    "Esplendor by Wyndham": "Esplendor",
    "waterwalk": "WaterWalk",
    "sports-illustrated": "Sports Illustrated Resorts",
    "Caesars Rewards": "Caesars",
  },
};

/** Tried in order against the hotel's name when the source gives no brand. */
const FROM_NAME: Record<Scraped, [RegExp, string][]> = {
  marriott: [
    [/\bautograph collection\b/i, "Autograph Collection"],
    [/\bluxury collection\b/i, "The Luxury Collection"],
    [/\btribute portfolio\b/i, "Tribute Portfolio"],
    [/\bj\.?w\.? marriott\b/i, "JW Marriott"],
    [/\bwestin\b/i, "Westin"],
    [/\bcitizenm\b/i, "citizenM"],
    [/\bstudiores\b/i, "StudioRes"],
    [/\bseries by marriott\b|\bthe fern\b.*\bseries\b/i, "Series by Marriott"],
    [/\bmgm collection\b/i, "MGM Collection"],
    [/^w [a-z]/i, "W Hotels"],
    [/^w hotels?$/i, "W Hotels"],
  ],
  hilton: [
    [/\boutset\b/i, "Outset Collection"],
    [/\blivsmart\b/i, "LivSmart Studios"],
    [/\byotel/i, "YOTEL"],
    [/\bapartments? (?:collection )?by hilton\b/i, "Apartment Collection"],
  ],
  hyatt: [
    [/\bunder canvas\b|\bulum\b/i, "Under Canvas"],
    [/\bimpression\b.*\bsecrets\b/i, "Impression by Secrets"],
    [/\bthe standard\b/i, "The Standard"],
    [/^dream\b/i, "Dream"],
    [/^hyatt on the bund/i, "Grand Hyatt"],
  ],
  ihg: [],
  accor: [
    [/\bemblems collection\b/i, "Emblems Collection"],
    [/\bmgallery\b/i, "MGallery"],
    [/\bmorgans originals\b/i, "Morgans Originals"],
    [/\bparis society\b/i, "Paris Society"],
    [/\bm[öo]venpick\b/i, "Mövenpick"],
    [/^(?:maison )?delano\b/i, "Delano"],
    [/\bfaena\b/i, "Faena"],
    [/^fairmont\b/i, "Fairmont"],
    [/^cassia\b/i, "Cassia"],
    [/^garrya\b/i, "Garrya"],
    [/^homm\b/i, "Homm"],
    [/^folio\b/i, "Folio"],
    [/^hyde\b/i, "Hyde"],
    [/^intercityhotel\b/i, "IntercityHotel"],
    [/^jaz in the city\b/i, "Jaz in the City"],
    [/^maxx\b/i, "MAXX"],
    [/^steigenberger\b/i, "Steigenberger"],
    [/^zleep\b/i, "Zleep"],
    [/^sls\b/i, "SLS"],
    [/^the hoxton\b/i, "The Hoxton"],
    [/^orient express\b/i, "Orient Express"],
    [/^jaypee\b/i, "Jaypee"],
    [/\bpark royal\b/i, "Park Royal"],
    [/^club regina\b/i, "Club Regina"],
  ],
  wyndham: [],
};

const IHG_PATH: Record<string, string> = {
  "atwellsuites": "Atwell Suites",
  "ruby-hotels": "Ruby",
  "holiday-inn-the-niu": "Holiday Inn - the niu",
  "noted-collection": "Noted Collection",
};

const OTHER: Record<Scraped, string> = {
  marriott: "Other Marriott",
  hilton: "Other Hilton",
  hyatt: "Other Hyatt partners",
  ihg: "Other IHG",
  accor: "Other Accor",
  wyndham: "Other Wyndham",
};

export function brandFromName(chain: Scraped, name: string): string | undefined {
  return FROM_NAME[chain].find(([pattern]) => pattern.test(name))?.[1];
}

export function brandName(chain: Scraped, raw: string | undefined, name: string, web = ""): string {
  const vague = !raw || raw === "Hyatt Partners";
  if (vague) {
    const guess = brandFromName(chain, name) ?? (chain === "ihg" ? IHG_PATH[web.match(/ihg\.com\/([^/]+)/)?.[1] ?? ""] : undefined);
    if (guess) return guess;
  }
  return raw ? (RENAME[chain][raw] ?? raw) : OTHER[chain];
}

export type { Scraped };
