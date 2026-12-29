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
