import { expect, test, vi } from "vitest";
import { START } from "../../../web/src/explore/view.ts";
import { Net } from "../../../web/src/flights/net.ts";
import { buildFlightIndex } from "../../../web/src/flights/search.ts";
import { packCommittedFlights } from "../../../tools/site/flights.ts";
import { addFrom, dropFrom, offers } from "./from.ts";

const files = packCommittedFlights()!.files;
const net = new Net(JSON.parse(files.get("routes.json")!), JSON.parse(files.get("airports.json")!), JSON.parse(files.get("near.json")!));
const index = buildFlightIndex(net);

test("the search offers only places to leave from", () => {
  expect(offers(net, index, "", START).map((o) => o.go.from)).toEqual(["SFO", "NYC", "ORD", "LON"]);
  const found = offers(net, index, "denver", START);
  expect(found[0]).toMatchObject({ kind: "airport", there: false, right: "", go: { from: "DEN" } });
  expect(offers(net, index, "united", START).every((o) => o.kind === "airport")).toBe(true);
  const grounded = vi.spyOn(net, "legs").mockReturnValue([]);
  expect(offers(net, index, "denver", START)[0]!.right).toBe("No regular flights");
  grounded.mockRestore();
});

test("one that shares an airport with a place that is there says so", () => {
  const view = { ...START, from: ["NYC"] };
  const jfk = offers(net, index, "jfk", view)[0]!;
  expect(jfk).toMatchObject({ there: true, right: "Added" });
  expect(jfk.sub).toContain("Part of New York");
  expect(offers(net, index, "denver", view)[0]!.there).toBe(false);
});

test("a second place is added and a third takes its place, with the filters kept", () => {
  const view = { ...START, from: ["SFO"], chains: ["hyatt" as const], most: 360, to: "DEN" };
  const two = addFrom(view, "BOS");
  expect(two).toEqual({ ...view, from: ["SFO", "BOS"], to: "" });
  expect(addFrom(two, "ORD").from).toEqual(["SFO", "ORD"]);
  expect(addFrom(START, "ORD").from).toEqual(["ORD"]);
  expect(dropFrom(two, "SFO")).toEqual({ ...two, from: ["BOS"] });
});
