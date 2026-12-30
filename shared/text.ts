/** Lower case, no accents, punctuation as spaces: the form names are compared in. */
export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\p{M}'’‘ʻʼ`.]/gu, "")
    .toLowerCase()
    .replace(/ß/g, "ss").replace(/ø/g, "o").replace(/ł/g, "l").replace(/đ/g, "d").replace(/ı/g, "i").replace(/æ/g, "ae").replace(/œ/g, "oe")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const SAME: Record<string, string> = { saint: "st", sainte: "ste", mount: "mt", ko: "koh", fort: "ft" };

/** fold(), with words that are written two ways made one: "Saint Louis" and "St. Louis". */
export const searchKey = (text: string) => fold(text).replace(/[^ ]+/g, (word) => SAME[word] ?? word);

/** A name as part of an address: "gare-de-lyon". */
export const slug = (text: string) => fold(text).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** The id of a town that shares its name with no other in its country. */
export const townId = (name: string, country: string) => `${slug(name)}-${country.toLowerCase()}`;
