// What the Trains side shows, kept in its address: ?train=paris-fr, ?train=paris-fr~lyon-fr, ?rail=amtrak,
// ?rail=amtrak&line=coast-starlight.
import { CHAINS, type ChainId } from "../../../shared/chains.ts";

export interface View {
  /** The id of a town, or of one of its stations. */
  from: string;
  /** Only with `from`. */
  to: string;
  company: string;
  /** One route of that company, from service.ts, and whether its trains the other way are shown. */
  line: string;
  back: boolean;
  /** Which list is open. "" is the first: a place's destinations, or a company's routes. */
  by: "" | "place" | "route" | "station";
  /** Shows only places with this chain's hotels. */
  chain: ChainId | "";
  /** The weekday whose trains are listed, 0 for Monday, or -1 for today. */
  day: number;
}

export const START: View = { from: "", to: "", company: "", line: "", back: false, by: "", chain: "", day: -1 };
export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

const id = (text: string | null | undefined) => (/^[@a-z0-9.,_-]{2,90}$/i.test(text ?? "") ? text! : "");

export function readTrains(query: string): View {
  const params = new URLSearchParams(query);
  const [from, to] = (params.get("train") ?? "").split("~").map(id);
  const by = params.get("by");
  const company = id(params.get("rail"));
  const line = (!from && company && id(params.get("line"))) || "";
  return {
    from: from ?? "", to: (from && to !== from && to) || "", company, line, back: !!line && params.has("back"),
    by: (from ? (["route", "station"] as const) : (["place"] as const)).find((b) => b === by) ?? "",
    chain: CHAINS.find((c) => c.id === params.get("chain"))?.id ?? "", day: DAYS.indexOf(params.get("day") ?? ""),
  };
}

export function writeTrains({ from, to, company, line, back, by, chain, day }: View): string {
  const parts = [from ? `train=${from}${to ? `~${to}` : ""}` : company ? "" : "train", company && `rail=${company}`, !from && company && line ? `line=${line}${back ? "&back" : ""}` : "", by && !to && (from ? !company && by !== "place" : company && !line && by === "place") ? `by=${by}` : "", chain && `chain=${chain}`, (to || line) && DAYS[day] ? `day=${DAYS[day]}` : ""];
  return `?${parts.filter(Boolean).join("&")}`;
}
