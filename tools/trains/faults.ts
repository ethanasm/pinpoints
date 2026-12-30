// What is wrong with a file of tracks, so that a bad one is never written. Pure.
import { km } from "../../shared/geo.ts";
import type { TracksFile } from "../../shared/tracks.ts";

/** How far a way can end from its station, and one piece from the next, in kilometres. Both are across a wide station at most. */
const [ASIDE, GAP] = [2.5, 1.7];

export function faults({ stations, lines, ways, grid }: TracksFile): string[] {
  const out: string[] = [];
  const ends = lines.map((steps) => {
    let [x, y] = [0, 0];
    const at = () => ({ lon: (x * grid) / 1e6, lat: (y * grid) / 1e6 });
    let first;
    for (let i = 0; i < steps.length; i += 2) { x += steps[i]!; y += steps[i + 1]!; first ??= at(); }
    return [first ?? at(), at()] as const;
  });
  /** Where a piece starts or stops, in the direction it is taken. */
  const tip = (d: number, last: boolean) => ends[d >> 1]![(d & 1) === (last ? 1 : 0) ? 0 : 1]!;
  const spot = (i: number) => ({ lat: stations[i]![0], lon: stations[i]![1] });
  for (const [a, b, ...way] of ways) {
    if (!way.length) continue;
    const name = `${spot(a!).lat},${spot(a!).lon} to ${spot(b!).lat},${spot(b!).lon}`;
    if (way.some((d) => !ends[d >> 1])) { out.push(`${name} uses track that isn't there`); continue; }
    if (km(spot(a!), tip(way[0]!, false)) > ASIDE || km(spot(b!), tip(way.at(-1)!, true)) > ASIDE) out.push(`${name} doesn't reach its station`);
    else if (way.some((d, i) => i && km(tip(way[i - 1]!, true), tip(d, false)) > GAP)) out.push(`${name} has a gap`);
  }
  const none = ways.filter((w) => w.length === 2).length;
  if (none > ways.length / 50) out.push(`${none} of ${ways.length} stretches have no track`);
  return out;
}
