import { expect, test } from "vitest";
import { areaBox, holds } from "../../shared/geo.ts";
import type { Hotel } from "../../web/src/data.ts";
import { hotelItem, type Saved } from "../../web/src/saved.ts";
import { findHotels } from "./found.ts";

const hotel = (id: string, lat: number, lon: number) => ({ id, chain: "hyatt", brand: "Andaz", name: id, lat, lon }) as Hotel;
const saved = (h: Hotel): Saved => ({ ...hotelItem(h), when: 1 });
const [maui, fiji, closed] = [hotel("hyatt:a", 20.68, -156.44), hotel("hyatt:b", -17.77, 179.99), hotel("hyatt:c", 20.69, -156.44)];

test("finds each where it was, says which are gone, and reads no more of the map than it has to", async () => {
  const asked: string[] = [];
  const hotelsIn = async (area: string) => { asked.push(area); const box = areaBox(area)!; return [maui, fiji].filter((h) => holds(box, h)); };
  const found = await findHotels([maui, fiji, closed].map(saved), hotelsIn);
  expect([...found.values()]).toEqual([maui, fiji]);
  expect(asked).toHaveLength(4);
});

test("still finds one whose spot was corrected", async () => {
  const moved = { ...maui, lat: 20.8 };
  const found = await findHotels([saved(maui)], async (area) => [moved].filter((h) => holds(areaBox(area)!, h)));
  expect([...found.values()]).toEqual([moved]);
});
