// Turning what the chains publish into names people recognise.
const SMALL = new Set(["a", "an", "and", "at", "by", "de", "del", "der", "des", "di", "du", "en", "et", "for", "in", "near", "of", "on", "the", "to", "und", "y"]);
const FIXED: Record<string, string> = { ac: "AC", jw: "JW", mgm: "MGM", nyc: "NYC", dc: "DC", us: "US", usa: "USA", uk: "UK", sls: "SLS", spa: "Spa", ii: "II", iii: "III", ritz: "Ritz", citizenm: "citizenM", studiores: "StudioRes", edition: "EDITION", "m": "M", w: "W", ncr: "NCR", itc: "ITC", dfw: "DFW", jfk: "JFK", lax: "LAX" };

const capital = (word: string) => word.replace(/^([("'‘]*)(\p{L})/u, (_, lead: string, letter: string) => lead + letter.toUpperCase());

/** Title case, keeping small words small and known initials capital. */
export function titleCase(text: string): string {
  return text
    .toLowerCase()
    .split(/\s+/)
    .map((word, i) => {
      const fixed = FIXED[word.replace(/[^\p{L}]/gu, "")];
      if (fixed) return word.replace(/\p{L}+/u, fixed);
      if (i > 0 && SMALL.has(word)) return word;
      return word.split("-").map(capital).join("-");
    })
    .join(" ");
}

/** "JW Marriott Hotel Beijing Central 北京珠三角JW万豪酒店" says the same thing twice. Keep the Latin half. */
function dropSecondScript(name: string): string {
  const other = name.search(/(?![\p{Script=Latin}\p{Script=Common}])\p{L}/u);
  const latin = other < 0 ? name : name.slice(0, other).replace(/[\s(（|/-]+$/, "");
  return latin.length > 7 ? latin : name;
}

/** Tidies a published name: spacing, trademark signs, and names typed in capitals. */
export function cleanName(raw: string): string {
  const name = raw.replace(/[™®©]/g, "").replace(/[\s\u00a0]+/g, " ").replace(/\s+,/g, ",").trim();
  const latin = dropSecondScript(name);
  const letters = latin.replace(/\P{Script=Latin}/gu, "");
  const shouting = letters.length > 8 && letters.length > latin.length / 2 && letters === letters.toUpperCase() && letters !== letters.toLowerCase();
  return shouting ? titleCase(latin) : latin;
}

/** "the-us-grant-a-luxury-collection-hotel-san-diego" to "The US Grant, a Luxury Collection Hotel, San Diego". */
export function nameFromSlug(slug: string): string {
  return titleCase(slug.replace(/-+/g, " ").trim())
    .replace(/ (Autograph Collection|(?:a|an) (?:Luxury Collection|Tribute Portfolio|Autograph Collection)(?: (?:Hotel|Resort))?)\b/i, ", $1")
    .replace(/(Luxury Collection (?:Hotel|Resort)) (?!and |&)/, "$1, ")
    .replace(/ Resort and Spa/, " Resort & Spa")
    .replace(/ Hotel and Suites/, " Hotel & Suites");
}
