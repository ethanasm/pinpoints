import { expect, test } from "vitest";
import { links } from "../../e2e/atlas/contract.json";
import type { Airport, Leg } from "../flights/net.ts";
import { flightsOf, question, trackLink, TRACKER } from "./link.ts";

const airport = (code: string) => ({ code }) as Airport;
const flight = (from: string, to: string) => ({ from: airport(from), to: airport(to) });
const agreed = (name: string) => `${TRACKER}?${links.find((l) => l.case === name)!.query}`;
const UA = { iata: "UA" };

test("says what was agreed, letter by letter", () => {
  expect(trackLink("pinpoints", flight("SFO", "DEN"))).toBe(agreed("a route from the website"));
  expect(trackLink("pinpoints_ios", flight("SFO", "DEN"), { airline: UA })).toBe(agreed("with an airline, from the iPhone app"));
  expect(trackLink("pinpoints", flight("BOS", "DEN"), { alliance: "STAR_ALLIANCE", month: 4 })).toBe(agreed("a month is only a suggestion"));
  expect(trackLink("pinpoints", flight("SFO", "DEN"), { back: "?fly=SFO" })).toBe(agreed("the way back to Pinpoints"));
});

test("an airline says more than an alliance, and one without two letters leaves both out", () => {
  const asked = (airline: { iata: string }) => new URL(trackLink("pinpoints", flight("SFO", "DEN"), { airline, alliance: "STAR_ALLIANCE" })).searchParams;
  expect([asked(UA).get("airline"), asked(UA).has("alliance")]).toEqual(["UA", false]);
  expect([asked({ iata: "" }).has("airline"), asked({ iata: "" }).has("alliance")]).toEqual([false, false]);
});

test("what it leads back to stays whole, and is never another site", () => {
  const back = "?explore=SFO~BOS&chain=marriott~hyatt&month=4&dry&to=DEN";
  expect(new URL(trackLink("pinpoints", flight("SFO", "DEN"), { back })).searchParams.get("return_to")).toBe(`https://pinpoints.ethanasm.me/${back}`);
  expect(new URL(new URL(trackLink("pinpoints", flight("SFO", "DEN"), { back: ".example.com/" })).searchParams.get("return_to")!).origin).toBe("https://pinpoints.ethanasm.me");
});

test("each flight is there once, by traveler and then by how often it goes", () => {
  const way = (from: string, to: string, n: number, legs: unknown[] = [{}]) => ({ ...flight(from, to), n, legs: legs as Leg[] });
  const flights = flightsOf([[way("SFO", "MDW", 14), way("SFO", "ORD", 130), way("SFO", "GYY", 3, [])], [way("BOS", "ORD", 0), way("SFO", "ORD", 130)]]);
  expect(flights.map((f) => `${f.from.code} ${f.to.code} ${f.n}`)).toEqual(["SFO ORD 130", "SFO MDW 14", "BOS ORD 0"]);
  expect(question(flights)).toBe("Which departure would you like to track?");
  expect(question(flights.slice(0, 2))).toBe("Which flight would you like to track?");
  expect(flightsOf([[]])).toEqual([]);
});
