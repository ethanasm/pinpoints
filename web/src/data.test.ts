import { expect, test } from "vitest";
import { Data } from "./data.ts";

const row = (id: string, places: number[]) => [id, 0, id, "", "Italy", 43, 11, "", "2026-12-12", 0, places];
const PLACES = { built: "2026-12-28", shards: ["it"], boxes: [[7, 36, 19, 47]], places: [["tuscany", "Tuscany", "Italy", 1, [], 0, 3, [0]], ["pisa", "Pisa", "Italy", 1, [], 0, 1, [0]]] };
const ROWS = [row("hilton:a", [0]), row("hilton:b", [0, 1]), row("hyatt:c", [0])];

test("trying again after a file with a bad row lists each hotel once", async () => {
  for (const bad of [0, 1, 2]) {
    let broken = 2;
    const data = await Data.load(async (name) => (name === "places.json" ? PLACES : { brands: ["Conrad"], hotels: broken-- > 0 ? ROWS.map((r, i) => (i === bad ? null : r)) : ROWS }));
    const [tuscany, pisa] = [data.place("tuscany")!, data.place("pisa")!];
    for (let i = 0; i < 2; i++) await expect(data.hotelsIn(tuscany)).rejects.toThrow();
    expect(data.hotel("hilton:a")).toBeUndefined();
    const ids = async (place: typeof pisa) => (await data.hotelsIn(place)).map((h) => h.id);
    expect(await Promise.all([ids(tuscany), ids(pisa)])).toEqual([["hilton:a", "hilton:b", "hyatt:c"], ["hilton:b"]]);
    expect(await ids(tuscany)).toHaveLength(3);
  }
});
