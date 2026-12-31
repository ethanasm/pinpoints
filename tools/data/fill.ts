// Filling what All The Places misses from Overture's places.
//
// Its Marriott scraper skips Autograph Collection, The Luxury Collection and Tribute Portfolio on
// purpose, and JW Marriott, W and Westin by accident. Marriott's web addresses carry its five
// letter hotel code, so a place that links to marriott.com says exactly which hotel it is.
import type { Hotel } from "../../shared/data.ts";
import { fold } from "../../shared/text.ts";
import { round, type Sighting } from "./atp.ts";
import { brandFromName } from "./brands.ts";
import { byId, metres } from "./merge.ts";
import type { Town } from "./geo.ts";
import { cleanName, nameFromSlug } from "./names.ts";
import type { Place } from "./overture.ts";

const MISSING = new Set(["Autograph Collection", "The Luxury Collection", "Tribute Portfolio", "JW Marriott", "Westin", "W Hotels", "citizenM", "StudioRes", "Series by Marriott", "MGM Collection"]);
const BY_BRAND_FIELD: Record<string, string> = { "W Hotels Worldwide": "W Hotels", "Westin Hotels & Resorts": "Westin", "The Luxury Collection": "The Luxury Collection" };
/** Counties in China and Turkey are often further than this from the city they belong to, so this only asks for a look. */
const STRAY_KM = 40;
const NOT_CODES = new Set(["hotel", "local", "photo", "event", "about", "deals", "rooms", "meeti", "resta", "search", "loyal", "brand", "maps", "offer"]);
// A bar, spa or car park inside the hotel, as opposed to the hotel.
const INSIDE = /\b(restaurants?|bar|grill|lounge|café|cafe|coffee|spa at|pool|parking|gym|fitness|ballroom|salon|bistro|kitchen|suite|golf club|weddings?|events?|starbucks|store|shop|reclutamiento|valet|green room|(?<!(?:&|and|resort) )spa$|recruit\w*|villa rental|condos?|rentals?)\b/i;

/** The hotel code and name slug in a marriott.com address. */
export function marriottLink(url: string): { code: string; slug: string } | null {
  const path = url.toLowerCase().match(/^https?:\/\/(?:[a-z-]+\.)*(?:marriott|ritzcarlton)\.com\/([^?#]*)/)?.[1];
  if (path === undefined) return null;
  const parts = path.split("/").filter((p) => p && !/^[a-z]{2}(-[a-z]{2,4})?$/.test(p));
  // Offer pages end with the hotel: /offers/stay-longer-off-123/savwi-the-westin-savannah.
  const offer = parts[0] === "offers" ? parts.slice(1).find((p) => /^[a-z]{5}-/.test(p) && p === parts.at(-1) && brandFromName("marriott", nameFromSlug(p.slice(6)))) : undefined;
  const last = offer ?? (parts[0] === "hotels" ? parts.slice(1).find((p) => /^[a-z]{5}(-|$)/.test(p) && !NOT_CODES.has(p.slice(0, 5)) && !/^(travel|hotel-|fact-|event-)/.test(p)) : parts.length === 1 && /^[a-z]{5}$/.test(parts[0]!) ? parts[0] : undefined);
  if (!last || NOT_CODES.has(last.slice(0, 5))) return null;
  return { code: last.slice(0, 5), slug: last.slice(6) };
}

export function ihgCode(url: string): string | null {
  return url.toLowerCase().match(/ihg\.com\/.*\/([a-z0-9]{5})\/hoteldetail/)?.[1] ?? null;
}

/** Just a brand, with nothing to say which hotel. */
const bare = (name: string) => /^(the )?(autograph collection|luxury collection|tribute portfolio|jw marriott|westin|w)( hotels?| resorts?| suites?| portfolio)*$/i.test(name.trim());

const score = (p: Place) => p.confidence + (p.lodging ? 1 : 0) - (INSIDE.test(p.name) ? 1 : 0);

/** Hotels of the brands the scraper misses. `known` is every Marriott hotel it did find. */
export function missingMarriotts(places: Place[], known: Sighting[], date: string): Hotel[] {
  const codes = new Set(known.map((h) => h.id));
  const found = new Map<string, { best: Place; slug: string; closed: boolean }>();
  for (const place of places) {
    for (const url of place.websites) {
      const link = marriottLink(url);
      if (!link) continue;
      const old = found.get(link.code);
      found.set(link.code, {
        best: old && score(old.best) >= score(place) ? old.best : place,
        slug: [old?.slug ?? "", link.slug].sort((a, b) => b.length - a.length)[0]!,
        closed: (old?.closed ?? false) || (place.closed && place.lodging),
      });
    }
  }

  const hotels: Hotel[] = [];
  for (const [code, { best, slug, closed }] of found) {
    const id = `marriott:${code}`;
    if (codes.has(id) || closed || /sonder/.test(slug) || /\bsonder\b/i.test(best.name)) continue;
    const fromSlug = slug ? nameFromSlug(slug) : "";
    const brand = brandFromName("marriott", fromSlug) ?? brandFromName("marriott", best.name) ?? BY_BRAND_FIELD[best.brand ?? ""] ?? (fromSlug ? undefined : best.brand ?? undefined);
    if (!brand || !MISSING.has(brand) || best.confidence < 0.5) continue;
    const own = cleanName(best.name);
    // Overture often has just the brand ("Westin") or a restaurant. The web address has the full name.
    const name = !bare(own) && brandFromName("marriott", own) === brand && !INSIDE.test(own) ? own : fromSlug || (bare(own) && best.city ? `${own}, ${best.city}` : own);
    if (INSIDE.test(name) && !fromSlug) continue;
    hotels.push(toHotel(id, brand, name, best, `https://www.marriott.com/${code.toUpperCase()}`, date));
  }

  return hotels.sort(byId);
}

function toHotel(id: string, brand: string, name: string, p: Place, web: string, seen: string): Hotel {
  return { id, chain: "marriott", brand, name, street: p.street ?? "", city: p.city ?? "", region: p.region ?? "", country: p.country ?? "", lat: round(p.lat), lon: round(p.lon), web, seen, src: "overture" };
}

/**
 * Filled hotels that look wrong, for a person to check: far from the others whose code starts with
 * the same airport, or at the address of another. Marriott gives a hotel a new code when its brand
 * changes, and Overture can keep the old one.
 */
export function suspects(filled: Hotel[], known: Hotel[]): string[] {
  const all = [...known, ...filled].filter((h) => h.chain === "marriott");
  const airport = (h: Hotel) => h.id.slice(9, 12);
  const out: string[] = [];
  for (const h of filled) {
    const peers = all.filter((o) => o !== h && airport(o) === airport(h)).map((o) => metres(o, h)).sort((a, b) => a - b);
    if (peers.length > 1 && peers[Math.floor(peers.length / 2)]! > 600_000) out.push(`${h.id} ${h.name}: far from the other ${airport(h).toUpperCase()} hotels`);
    for (const o of all) if (o.id !== h.id && metres(o, h) < 20) out.push(`${h.id} ${h.name}: same spot as ${o.id} ${o.name}`);
  }
  return out;
}

/**
 * Hotels far from every town of the name in their address, for a person to check: some chains type
 * positions by hand, and a wrong digit puts one in another city. Only those that are new or have
 * moved, so that ones already looked at don't come back every week.
 */
export function strays(hotels: Hotel[], towns: Town[], previous: Hotel[]): string[] {
  const named = new Map<string, Town[]>();
  for (const t of towns) named.set(`${t.country} ${t.city}`, [...(named.get(`${t.country} ${t.city}`) ?? []), t]);
  const old = new Map(previous.map((h) => [h.id, h]));
  return hotels.flatMap((h) => {
    const was = old.get(h.id);
    if (was && metres(was, h) < 1_000) return [];
    const away = Math.min(...(named.get(`${h.country} ${fold(h.city)}`) ?? []).map((t) => metres(t, h)));
    return Number.isFinite(away) && away > STRAY_KM * 1_000 ? [`${h.id} ${h.name}: ${Math.round(away / 1_000)} km from ${h.city}`] : [];
  });
}

/** Positions for IHG hotels whose page had none. */
export function fillPositions(hotels: Sighting[], places: Place[]): Hotel[] {
  const at = new Map<string, Place>();
  for (const place of places)
    for (const url of place.websites) {
      const code = ihgCode(url);
      if (code && score(place) > (at.has(code) ? score(at.get(code)!) : 0)) at.set(code, place);
    }
  return hotels.flatMap((h) => {
    if (h.lat !== null && h.lon !== null) return [h as Hotel];
    const place = h.chain === "ihg" ? at.get(h.id.slice(4)) : undefined;
    return place ? [{ ...h, lat: round(place.lat), lon: round(place.lon), country: h.country || (place.country ?? ""), city: h.city || (place.city ?? "") }] : [];
  });
}
