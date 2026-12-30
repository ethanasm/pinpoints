// What the Trains side shows, kept in its address: ?train=paris-fr, ?train=paris-fr~lyon-fr, ?rail=amtrak.
import { CHAINS, type ChainId } from "../../../shared/chains.ts";

export interface View {
  /** The id of a town, or of one of its stations. */
  from: string;
  /** Only with `from`. */
  to: string;
  company: string;
  by: "place" | "company" | "station";
  /** Shows only places with this chain's hotels. */
  chain: ChainId | "";
  /** The weekday whose trains are listed, 0 for Monday, or -1 for today. */
  day: number;
}

export const START: View = { from: "", to: "", company: "", by: "place", chain: "", day: -1 };
export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

const id = (text: string | null | undefined) => (/^[@a-z0-9.,_-]{2,90}$/i.test(text ?? "") ? text! : "");

export function readTrains(query: string): View {
  const params = new URLSearchParams(query);
  const [from, to] = (params.get("train") ?? "").split("~").map(id);
  const by = params.get("by");
  return {
    from: from ?? "", to: (from && to !== from && to) || "", company: id(params.get("rail")), by: by === "company" || by === "station" ? by : "place",
    chain: CHAINS.find((c) => c.id === params.get("chain"))?.id ?? "", day: DAYS.indexOf(params.get("day") ?? ""),
  };
}

export function writeTrains({ from, to, company, by, chain, day }: View): string {
  const parts = [from ? `train=${from}${to ? `~${to}` : ""}` : company ? "" : "train", company && `rail=${company}`, by !== "place" && from && !to && !company ? `by=${by}` : "", chain && `chain=${chain}`, to && DAYS[day] ? `day=${DAYS[day]}` : ""];
  return `?${parts.filter(Boolean).join("&")}`;
}
