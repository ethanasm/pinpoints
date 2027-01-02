// The map of one place: only the flights that go there.
import type { ExplorePage } from "../../../web/src/explore/page.ts";
import type { Place } from "../../../web/src/flights/explore.ts";
import type { Scene } from "../../../web/src/side/scene.ts";

export function sceneTo({ scene }: Pick<ExplorePage, "scene">, { code, airports }: Pick<Place, "code" | "airports">): Scene {
  const there = new Set(airports.map((a) => a.airport.code));
  const routes = scene.routes.filter(([, to]) => there.has(to.id));
  const ends = new Set(routes.flatMap(([from, to]) => [from.id, to.id]));
  return { ...scene, key: `${scene.key} to ${code}`, routes, dots: scene.dots.filter((dot) => ends.has(dot.place.id)), bold: true };
}
