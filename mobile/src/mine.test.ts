import { expect, test } from "vitest";
import { CHAINS } from "../../shared/chains.ts";
import { inOrder, named, programLabel, readMine, writeMine, yours } from "./mine.ts";

test("keeps the programs, in their usual order", () => {
  expect(readMine(writeMine(inOrder(["hyatt", "marriott"])))).toEqual(["marriott", "hyatt"]);
  expect(readMine(writeMine([]))).toEqual([]);
});

test("asks again when what was kept can't be read, and drops a program it doesn't know", () => {
  expect(readMine("")).toBeNull();
  expect(readMine("{}")).toBeNull();
  expect(readMine('["hyatt","gone",3]')).toEqual(["hyatt"]);
});

test("ticking every program is the same as no filter", () => {
  expect(inOrder(CHAINS.map((c) => c.id))).toEqual([]);
  expect(yours(null).chains.size + yours([]).chains.size).toBe(0);
  expect([...yours(["hyatt"]).chains]).toEqual(["hyatt"]);
});

test("names them", () => {
  expect(named(["marriott", "hyatt"])).toBe("Marriott Bonvoy and Hyatt");
  expect(named(["marriott", "hilton", "hyatt"])).toBe("Marriott Bonvoy, Hilton, and Hyatt");
});

test("the button says when it is your programs that are ticked", () => {
  expect(programLabel(new Set(["hyatt", "marriott"]), ["marriott", "hyatt"])).toBe("Your programs");
  expect(programLabel(new Set(["hyatt", "ihg"]), ["marriott", "hyatt"])).toBe("Program: 2");
  expect(programLabel(new Set(["hyatt"]), ["hyatt"])).toBe("Hyatt");
  expect(programLabel(new Set(), [])).toBe("Program");
  expect(programLabel(new Set(), null)).toBe("Program");
});
