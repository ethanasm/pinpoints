// What depends on where someone is: the currency they pay in, and the rules that come with it.

// The second line is parts of France and Finland that have codes of their own.
const EU = new Set(("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE "
  + "GF GP MF MQ RE YT AX").split(" "));
/** Places outside the EU with the same rule about asking before a page loads somebody else's code. */
const SAME_PRIVACY = new Set(["GB", "NO", "IS", "LI", "CH"]);

/** EU countries with money of their own, where the price is set in that. It is the same as in the App Store. */
const OWN_MONEY = { CZ: "czk", DK: "dkk", HU: "huf", PL: "pln", RO: "ron", SE: "sek" } as const;

export type Currency = "usd" | "eur" | "gbp" | (typeof OWN_MONEY)[keyof typeof OWN_MONEY];

/** Cloudflare's guess at the visitor's country, from their address. "XX" and "T1" (Tor) mean it doesn't know. */
export const countryOf = (request: Request): string => (request.headers.get("cf-ipcountry") ?? "").toUpperCase();

/**
 * Whether someone there can subscribe: in the US, and with `europe` in the EU and UK too. Other places expect
 * other tax in the price, or have rules we haven't looked at. Those who already have can use, manage and end it anywhere.
 * No country at all means there is no Cloudflare in front, as on a developer's machine.
 */
export const sellsIn = (country: string, mode: "test" | "live", europe: boolean): boolean =>
  country === "US" || (europe && (country === "GB" || EU.has(country))) || (country === "" && mode === "test");
/** Where the law wants emails that only we send. */
export const needsMail = (country: string): boolean => country === "GB" || EU.has(country);

/** Every one but dollars has VAT inside its price. */
export const currencyFor = (country: string): Currency => (country === "GB" ? "gbp" : country in OWN_MONEY ? OWN_MONEY[country as keyof typeof OWN_MONEY] : EU.has(country) ? "eur" : "usd");

/** Whether the EU's and UK's rules on ending a contract apply to a purchase. */
export const canWithdraw = (country: string | null, currency: string): boolean => (country !== null && (country === "GB" || EU.has(country))) || !["", "usd"].includes(currency);

/** Whether to ask before Google's panel loads. An unknown country is asked too. */
export const asksFirst = (country: string): boolean => !/^[A-Z]{2}$/.test(country) || country === "XX" || EU.has(country) || SAME_PRIVACY.has(country);
