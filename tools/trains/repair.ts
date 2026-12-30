// Mistakes in the feeds, and trains no railway runs. Pure.
import { km } from "../../shared/geo.ts";
import type { Stop, Timetable, Train } from "./gtfs.ts";

/**
 * Amtrak's file puts Vancouver, Washington on the clock of Vancouver, Canada, an hour ahead since that
 * one stopped changing. So trains seem to go back in time there, and get a day added to make up for it.
 */
export function repairAmtrak(t: Timetable): Timetable {
  const van = t.stations.get("VAN");
  if (!van || van.zone !== "America/Vancouver") return t;
  const trains = t.trains.map((train): Train => {
    const at = train.stops.findIndex((s) => s.station === "VAN");
    if (at < 0) return train;
    let day = 0;
    const stops: Stop[] = [];
    for (const [i, s] of train.stops.entries()) {
      const hour = i === at ? 60 : 0;
      const before = stops.at(-1);
      while (before && i >= at && s.arrives + hour + day - before.leaves > 1000) day -= 1440;
      stops.push({ ...s, arrives: s.arrives + hour + day, leaves: s.leaves + hour + day });
    }
    return { ...train, stops };
  });
  return { ...t, stations: new Map(t.stations).set("VAN", { ...van, zone: "America/Los_Angeles" }), trains };
}

/** Italo's file puts Treviso's station 5 km east of the town, away from everyone else's. */
export function repairItalo(t: Timetable): Timetable {
  return { ...t, stations: new Map([...t.stations].map(([id, s]) => [id, s.name === "Treviso Centrale" ? { ...s, lat: 45.6595, lon: 12.2461 } : s])) };
}

/** Faster than any train, over a distance where rounding to the minute doesn't matter. */
const FASTEST = 420;
/** Hours between two stops that no train takes, unless it covers the ground. */
const LONGEST = 10;

/** What is wrong with a train's times, if anything. */
export function impossible(train: Train, t: Timetable): string | undefined {
  for (const [i, s] of train.stops.entries()) {
    if (s.leaves < s.arrives) return "leaves before it arrives";
    if (!i) continue;
    const before = train.stops[i - 1]!;
    const minutes = s.arrives - before.leaves;
    if (minutes < 0) return "goes back in time";
    const far = km(t.stations.get(before.station)!, t.stations.get(s.station)!);
    if (far > 15 && far / ((minutes + 1) / 60) > FASTEST) return `${Math.round(far)} km in ${minutes} minutes`;
    if (minutes > LONGEST * 60 && far / (minutes / 60) < 25) return `${Math.round(minutes / 60)} hours for ${Math.round(far)} km`;
  }
  return undefined;
}
