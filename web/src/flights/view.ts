// What the Flights side shows, kept in its address: ?fly=SFO, ?fly=SFO~TYO, ?airline=UAL, ?fly=SFO&airline=UAL.
import { CHAINS, type ChainId } from "../../../shared/chains.ts";

export interface View {
  /** An airport's or a city's code. */
  from: string;
  /** Only with `from`. */
  to: string;
  airline: string;
  by: "place" | "airline";
  /** Shows only places with this chain's hotels. */
  chain: ChainId | "";
  /** The programs picked in Explore, whose hotels a route there is about. They hide nothing. Only with `to`. */
  near?: ChainId[];
}

export const START: View = { from: "", to: "", airline: "", by: "place", chain: "" };

const code = (text: string | null | undefined) => (/^[A-Z0-9]{3}$/i.test(text ?? "") ? text!.toUpperCase() : "");

export function readFlights(query: string): View {
  const params = new URLSearchParams(query);
  const [from, to] = (params.get("fly") ?? "").split("~").map(code);
  const chain = CHAINS.find((c) => c.id === params.get("chain"))?.id ?? "";
  const asked = (params.get("near") ?? "").split("~");
  const near = from && to && to !== from ? CHAINS.flatMap((c) => (asked.includes(c.id) ? [c.id] : [])) : [];
  return { from: from ?? "", to: (from && to !== from && to) || "", airline: code(params.get("airline")), by: params.get("by") === "airline" ? "airline" : "place", chain, ...(near.length && { near }) };
}

export function writeFlights({ from, to, airline, by, chain, near }: View): string {
  const parts = [from ? `fly=${from}${to ? `~${to}` : ""}` : airline ? "" : "fly", airline && `airline=${airline}`, by === "airline" && from && !to && !airline ? "by=airline" : "", chain && `chain=${chain}`, from && to && near?.length && `near=${near.join("~")}`];
  return `?${parts.filter(Boolean).join("&")}`;
}
