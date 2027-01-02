import { expect, test } from "vitest";
import { Climate } from "../../../shared/climate.ts";
import { explorePage } from "../../../web/src/explore/page.ts";
import { START } from "../../../web/src/explore/view.ts";
import { Extra } from "../../../web/src/flights/explore.ts";
import { Net } from "../../../web/src/flights/net.ts";
import { packCommittedFlights } from "../../../tools/site/flights.ts";
import { sceneTo } from "./scene.ts";

const read = <T>(name: string) => JSON.parse(packCommittedFlights()!.files.get(name)!) as T;
const routes = read<ConstructorParameters<typeof Net>[0]>("routes.json");
const net = new Net(routes, read("airports.json"), read("near.json"));
const know = { net, extra: new Extra(routes, read("filters.json")), climate: new Climate(null) };

test("a place's map has only the flights there, and both ends of each", () => {
  const page = explorePage(know, { ...START, from: ["SFO", "BOS"] }, true)!;
  const chicago = page.all.find((p) => p.airports.some((a) => a.airport.code === "ORD"))!;
  const scene = sceneTo(page, chicago);
  expect(new Set(scene.routes.map(([, to]) => to.id))).toEqual(new Set(chicago.airports.map((a) => a.airport.code)));
  expect(new Set(scene.dots.map((d) => d.place.id))).toEqual(new Set(scene.routes.flatMap(([from, to]) => [from.id, to.id])));
  expect(scene.dots.filter((d) => d.main).map((d) => d.place.id).sort()).toEqual(["BOS", "SFO"]);
  expect(scene.key).not.toBe(page.scene.key);
});
