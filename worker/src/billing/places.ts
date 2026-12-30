// What depends on where someone is: the currency they pay in, and the rules that come with it.

// The second line is parts of France and Finland that have codes of their own.
const EU = new Set(("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE "
  + "GF GP MF MQ RE YT AX").split(" "));
/** Places outside the EU with the same rule about asking before a page loads somebody else's code. */
const SAME_PRIVACY = new Set(["GB", "NO", "IS", "LI", "CH"]);

export type Currency = "usd" | "eur" | "gbp";

/** Cloudflare's guess at the visitor's country, from their address. "XX" and "T1" (Tor) mean it doesn't know. */
export const countryOf = (request: Request): string => (request.headers.get("cf-ipcountry") ?? "").toUpperCase();

/** Where the website sells. Other places expect other tax in the price, or have rules we haven't looked at. */
const SELLS = new Set(["US", "GB", ...EU]);
/**
 * Whether someone there can subscribe. Those who already have can use, manage and end it anywhere.
 * No country at all means there is no Cloudflare in front, as on a developer's machine.
 */
export const sellsIn = (country: string, mode: "test" | "live"): boolean => SELLS.has(country) || (country === "" && mode === "test");
/** Where the law wants emails that only we send. */
export const needsMail = (country: string): boolean => country === "GB" || EU.has(country);

/** Euros in all of the EU, also where the money is another: Stripe would otherwise add VAT on top of the dollar price. */
export const currencyFor = (country: string): Currency => (country === "GB" ? "gbp" : EU.has(country) ? "eur" : "usd");

/** Whether the EU's and UK's rules on ending a contract apply to a purchase. */
export const canWithdraw = (country: string | null, currency: string): boolean => (country !== null && (country === "GB" || EU.has(country))) || currency === "eur" || currency === "gbp";

/** Whether to ask before Google's panel loads. An unknown country is asked too. */
export const asksFirst = (country: string): boolean => !/^[A-Z]{2}$/.test(country) || country === "XX" || EU.has(country) || SAME_PRIVACY.has(country);
