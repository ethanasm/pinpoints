// Finding places by name. Pure, so the ranking can be tested without a page.
import { searchKey } from "../../shared/text.ts";
import type { Place } from "./data.ts";

interface Entry {
  place: Place;
  name: string;
  alias: string[];
  /** Name, other names and what it is in, each word after a space. */
  words: string;
  weight: number;
}

export type Index = Entry[];

/** Initials people type that are too short to be in the map data. */
const INITIALS: Record<string, string[]> = {
  "los-angeles-us-ca": ["LA"],
  "washington-us-dc": ["DC", "Washington DC"],
  "san-francisco-us-ca": ["SF"],
  "new-orleans-us-la": ["NOLA"],
  "kuala-lumpur-my-14": ["KL"],
};

const KIND_WEIGHT = { travel: 6, country: 3, city: 1, region: 1, county: -1, area: -2 } as const;

export function buildIndex(places: Place[]): Index {
  return places.map((place) => {
    const name = searchKey(place.name);
    const alias = [...place.alias, ...(INITIALS[place.id] ?? [])].map(searchKey);
    return { place, name, alias, words: ` ${[name, ...alias, searchKey(place.where)].join(" ")}`, weight: 0.6 * Math.log10(place.pop + 1) + 3 * Math.log10(place.count + 1) + KIND_WEIGHT[place.kind] };
  });
}

/** Best matches first: the start of a name, then of another name, then any words, then what it is in. */
export function search(index: Index, query: string, limit = 8): Place[] {
  const q = searchKey(query);
  if (!q) return [];
  const words = q.split(" ");
  const found: { entry: Entry; score: number }[] = [];
  for (const entry of index) {
    // "paris texas" and "florence italy" match on every word.
    if (!words.every((word) => entry.words.includes(` ${word}`))) continue;
    const tier = entry.name.startsWith(q) ? 4 : entry.alias.some((a) => a.startsWith(q)) ? 3 : ` ${entry.name}`.includes(` ${q}`) ? 2 : ` ${entry.name}`.includes(` ${words[0]}`) ? 1 : 0;
    const exact = entry.name === q || entry.alias.includes(q);
    // Weight stays under 30, so a tier always wins except that an exact other name ("NYC") ties the top one.
    found.push({ entry, score: (entry.name === q ? 5 : exact ? 4 : tier) * 30 + entry.weight + (exact ? 2 : 0) });
  }
  return found.sort((a, b) => b.score - a.score || (a.entry.place.id < b.entry.place.id ? -1 : 1)).slice(0, limit).map((f) => f.entry.place);
}

/** Splits a label around the part that matches, so it can be marked. Works on the text as written. */
export function mark(label: string, query: string): [string, string, string] {
  const q = searchKey(query);
  if (!q) return [label, "", ""];
  for (let start = 0; start < label.length; start++) {
    if (start > 0 && /[\p{L}\p{N}]/u.test(label[start - 1]!)) continue;
    if (!/[\p{L}\p{N}]/u.test(label[start]!)) continue;
    for (let end = start + 1; end <= label.length; end++) {
      const key = searchKey(label.slice(start, end));
      if (key === q) return [label.slice(0, start), label.slice(start, end), label.slice(end)];
      if (key.length > q.length + 6) break;
    }
  }
  return [label, "", ""];
}
