// What Explore shows, kept in its address: ?explore=SFO~BOS&chain=marriott~hyatt&most=360&month=4&dry&to=DEN.
import { CHAINS, type ChainId } from "../../../shared/chains.ts";
import type { Alliance } from "../../../shared/flights.ts";

export interface View {
  /** Where to leave from: an airport's or a city's code, one for each traveler. */
  from: string[];
  chains: ChainId[];
  airline: string;
  alliance: Alliance | "";
  /** The most minutes in the air, or 0 for any. */
  most: number;
  /** 1 to 12, or 0 for any. */
  month: number;
  /** Only with a month. */
  warm: boolean;
  dry: boolean;
  /** The place that is open. */
  to: string;
}

export const START: View = { from: [], chains: [], airline: "", alliance: "", most: 0, month: 0, warm: false, dry: false, to: "" };
/** What its start screen says, which is there before the rest of Explore. */
export const LEAD = "Start from your city. See every nonstop destination, then narrow it down by hotel program, flight time and weather.";
/** Where the globe behind it is seen from. */
export const OVER: [lon: number, lat: number] = [-110, 34];
/** Places to leave from, to start with. */
export const EXAMPLES = ["SFO", "NYC", "ORD", "LON"];
export const MOST_PLACES = 2;
export const ALLIANCES: [Alliance, string][] = [["STAR_ALLIANCE", "Star Alliance"], ["ONEWORLD", "oneworld"], ["SKYTEAM", "SkyTeam"]];

const code = (text: string | null | undefined) => (/^[A-Z0-9]{3}$/i.test(text ?? "") ? text!.toUpperCase() : "");
const whole = (text: string | null, most: number) => (/^\d{1,4}$/.test(text ?? "") && Number(text) <= most ? Number(text) : 0);
const list = (text: string | null) => [...new Set((text ?? "").split("~").filter(Boolean))];

export function readExplore(query: string): View {
  const params = new URLSearchParams(query);
  const month = whole(params.get("month"), 12);
  const asked = params.get("alliance")?.toUpperCase();
  return {
    from: [...new Set(list(params.get("explore")).map(code).filter(Boolean))].slice(0, MOST_PLACES),
    chains: list(params.get("chain")).filter((c): c is ChainId => CHAINS.some((x) => x.id === c)),
    airline: code(params.get("airline")), alliance: ALLIANCES.find(([id]) => id === asked)?.[0] ?? "", most: whole(params.get("most"), 1440),
    month, warm: !!month && params.has("warm"), dry: !!month && params.has("dry"), to: code(params.get("to")),
  };
}

export function writeExplore({ from, chains, airline, alliance, most, month, warm, dry, to }: View): string {
  const parts = [from.length ? `explore=${from.join("~")}` : "explore", chains.length && `chain=${chains.join("~")}`, airline && `airline=${airline}`, alliance && `alliance=${alliance.toLowerCase()}`,
    most && `most=${most}`, month && `month=${month}`, month && warm && "warm", month && dry && "dry", from.length && to && `to=${to}`];
  return `?${parts.filter(Boolean).join("&")}`;
}
