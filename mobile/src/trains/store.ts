// The trains, read from the phone when they are first needed: their tab, or a flight route.
import type { useRouter } from "expo-router";
import type { LinesFile, TownsFile } from "../../../shared/packed.ts";
import { Net } from "../../../web/src/trains/net.ts";
import { buildTrainIndex, type TrainIndex } from "../../../web/src/trains/search.ts";
import { readTrains, writeTrains, type View } from "../../../web/src/trains/view.ts";
import { newest } from "../files.ts";
import { breath } from "../pause.ts";
import { source } from "../source.ts";

export interface TrainData {
  net: Net;
  index: TrainIndex;
}
/** Who each timetable is from: country code, source, licence. */
type Credits = [country: string, source: string, license: string][];

/** Whether every timetable that is kept up is too old to show. */
export const outOfDate = (net: Net) => net.feeds.every((f) => f.asOf);

export const trainSource = source("trains", async (pack): Promise<TrainData> => {
  const get = <T,>(name: string): T => {
    const text = pack.read(name);
    if (text === null) throw new Error(`No ${name}`);
    return JSON.parse(text) as T;
  };
  await breath();
  const towns = get<TownsFile>("towns.json");
  const files = pack.names.filter((name) => name !== "towns.json" && name !== "credits.json").map((name) => get<LinesFile>(name));
  await breath();
  const net = new Net(towns, files, new Date().toISOString().slice(0, 10));
  await breath();
  return { net, index: buildTrainIndex(net) };
}, ({ net }) => outOfDate(net));

/** Read alone, so that the credits never wait for the trains. */
export const trainCredits = async () => JSON.parse((await newest("trains")).read("credits.json")!) as Credits;

/** What a screen shows is in its address, written as on the site. */
export const viewOf = (at: string | undefined): View => readTrains(at ?? "");
export const showing = (view: View) => ({ pathname: "/trains/show" as const, params: { at: writeTrains(view) } });
export type Router = ReturnType<typeof useRouter>;
/** From another tab, with the start screen under it to go back to. */
export function openTrains(router: Router, at: string): void {
  router.dismissTo("/trains");
  router.push({ pathname: "/trains/show", params: { at } });
}
