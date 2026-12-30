import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { daysIn, later, spotKey, type StationsFile, type TrainRow, type TrainsFile } from "../../shared/trains.ts";
import type { Division } from "../data/geo.ts";
import { daysOf, overlay, stationsFrom, toTrain, type Schedule } from "./british.ts";
import { FEEDS, latin, railwayName, timetableYear, type Feed } from "./feeds.ts";
import { problems, wrongRoutes } from "./gates.ts";
import { openFeed, readWeek, weeksOf, type Station, type Timetable } from "./gtfs.ts";
import { between, merge } from "./merge.ts";
import { pack } from "./pack.ts";
import { impossible, repairAmtrak, repairItalo } from "./repair.ts";
import { stationTown, townOf } from "./towns.ts";
import { candidates, easter, holiday, mondayOf } from "./weeks.ts";
import { ahead, zoneOf } from "./zones.ts";

describe("weeks", () => {
  it("knows Easter and the holiday weeks", () => {
    expect(easter(2027)).toBe("2027-03-28");
    expect(easter(2026)).toBe("2026-04-05");
    expect(mondayOf("2026-12-30")).toBe("2026-12-28");
    expect(holiday("2027-01-04")).toBe(true);
    expect(holiday("2027-01-11")).toBe(false);
    expect(holiday("2027-03-22")).toBe(true);
    expect(holiday("2027-03-29")).toBe(true);
    expect(holiday("2027-04-05")).toBe(false);
  });

  it("tries the furthest ordinary week first", () => {
    expect(candidates("2026-12-30")).toEqual(["2027-01-11", "2027-01-18"]);
    expect(candidates("2027-02-03")).toEqual(["2027-02-15", "2027-02-08", "2027-02-01", "2027-02-22"]);
  });

  it("finds Switzerland's file for the timetable year, which starts in December", () => {
    expect(timetableYear("2026-12-12")).toBe(2026);
    expect(timetableYear("2026-12-13")).toBe(2027);
    expect(timetableYear("2027-06-01")).toBe(2027);
  });

  it("moves days round the week", () => {
    expect(later(0b1000000, 1)).toBe(1);
    expect(later(1, -1)).toBe(0b1000000);
    expect(later(0b11111, 7)).toBe(0b11111);
    expect(daysIn(0b1010001)).toBe(3);
  });
});

describe("zones", () => {
  it("gives each place its own clock", () => {
    expect(ahead("Europe/Paris", "2027-01-11")).toBe(60);
    expect(ahead("Europe/Paris", "2027-07-05")).toBe(120);
    expect(zoneOf("GB", 51.5, -0.1)).toBe("Europe/London");
    expect(zoneOf("AU", -31.9, 115.9)).toBe("Australia/Perth");
    expect(zoneOf("AU", -27.5, 153)).toBe("Australia/Brisbane");
    expect(zoneOf("US", 40, -75)).toBeUndefined();
  });
});

const at = (lat: number, lon: number, name = "") => ({ name, lat, lon });
const stop = (station: string, arrives: number, leaves = arrives) => ({ station, arrives, leaves, use: 0 as const });

describe("repairs", () => {
  const amtrak = (zone: string): Timetable => ({
    zone: "America/New_York",
    stations: new Map<string, Station>([["PDX", at(45.53, -122.68)], ["VAN", { ...at(45.63, -122.69), zone }], ["KEL", at(46.14, -122.91)]]),
    // Vancouver an hour early, and the next stop a day late to make up for it.
    trains: [{ railway: "Amtrak", kind: "Cascades", number: "500", days: 127, stops: [stop("PDX", 675), stop("VAN", 630), stop("KEL", 730 + 1440)] }],
  });

  it("takes out Vancouver's lost hour and the false day after it", () => {
    const fixed = repairAmtrak(amtrak("America/Vancouver"));
    expect(fixed.trains[0]!.stops.map((s) => s.arrives)).toEqual([675, 690, 730]);
    expect(fixed.stations.get("VAN")!.zone).toBe("America/Los_Angeles");
  });

  it("leaves the feed alone once it is right", () => {
    const right = amtrak("America/Los_Angeles");
    expect(repairAmtrak(right)).toBe(right);
  });

  it("puts Italo's Treviso where the station is", () => {
    const t = { ...amtrak(""), stations: new Map([["1", { name: "Treviso Centrale", lat: 45.6522, lon: 12.3064 }], ["2", { name: "Ferrara", lat: 44.843, lon: 11.6036 }]]) };
    expect([...repairItalo(t).stations.values()].map((s) => s.lon)).toEqual([12.2461, 11.6036]);
  });

  it("finds trains that go back in time or too fast", () => {
    const t = amtrak("");
    const train = (stops: ReturnType<typeof stop>[]) => ({ ...t.trains[0]!, stops });
    expect(impossible(train([stop("PDX", 0), stop("VAN", 15), stop("KEL", 50)]), t)).toBeUndefined();
    expect(impossible(train([stop("PDX", 20), stop("VAN", 15)]), t)).toBe("goes back in time");
    expect(impossible(train([stop("PDX", 0), stop("KEL", 5)]), t)).toMatch(/km in 5 minutes/);
    expect(impossible(train([stop("PDX", 0), stop("KEL", 1500)]), t)).toMatch(/25 hours/);
  });
});

const file = (country: string, stations: [string, number, number][], trains: TrainRow[], extra: Partial<TrainsFile> = {}): TrainsFile => ({ source: "", license: "", country, week: "2027-01-11", read: "2026-12-30", zone: "Europe/Paris", stations: stations.map(([n, a, b]) => [n, a, b, 0]), trains, ...extra });
const PARIS: [string, number, number] = ["Paris Gare de Lyon", 48.844, 2.374];
const LYON: [string, number, number] = ["Lyon Part Dieu", 45.76, 4.859];
const TURIN: [string, number, number] = ["Torino Porta Susa", 45.072, 7.665];

describe("merge", () => {
  it("knows a station by its name, by its trains, or by being in the same spot", () => {
    const run: TrainRow[] = [["A", "a", [0, 1], [0, 0, 120, 120], [[480, 127, "1"], [540, 127, "2"], [600, 127, "3"]]]];
    const { places } = merge(new Map([
      ["a", file("FR", [PARIS, ["Lyon", 45.76, 4.859]], run)],
      // Half a mile off with another name, but the same trains leave at the same minutes.
      ["b", file("FR", [["Parigi", 48.85, 2.375], ["Lyon-Part-Dieu", 45.7601, 4.8591]], run)],
    ]));
    expect(places).toHaveLength(2);
  });

  it("keeps two stations of one source apart", () => {
    const { places } = merge(new Map([["a", file("DE", [["Den Haag HS", 52.0697, 4.3225], ["Den Haag Centraal", 52.0808, 4.3247]], [["A", "a", [0, 1], [0, 0, 4, 4], [[0, 1, "1"]]]])]]));
    expect(places).toHaveLength(2);
  });

  it("counts a train in two sources once, and only for the days both have it", () => {
    const { trains, repeats } = merge(new Map([
      ["fr", file("FR", [PARIS, LYON, TURIN], [["Trenitalia", "FR", [0, 1, 2], [0, 0, 120, 125, 345, 345], [[480, 0b11111, "9281"]]]])],
      ["it", file("IT", [LYON, TURIN], [["Trenitalia", "Frecciarossa", [0, 1], [0, 0, 221, 221], [[605, 0b111111, ""]]]])],
    ]));
    expect(repeats).toBe(5);
    expect(trains.map((t) => [t.feed, t.days])).toEqual([["fr", 0b11111], ["it", 0b100000]]);
  });

  it("lines up sources whose times are in other zones", () => {
    const { repeats } = merge(new Map([
      ["fr", file("FR", [PARIS, LYON], [["T", "FR", [0, 1], [0, 0, 120, 120], [[480, 127, ""]]]])],
      ["utc", file("FR", [PARIS, LYON], [["T", "FR", [0, 1], [0, 0, 120, 120], [[420, 127, ""]]]], { zone: "UTC" })],
    ]));
    expect(repeats).toBe(7);
  });

  it("lines up a file from before the clocks change with one from after", () => {
    const run = (n: number): TrainRow[] => [["T", "FR", [0, 1], [0, 0, 120, 120], [[n, 127, ""]]]];
    const { repeats } = merge(new Map([
      ["fr", file("FR", [PARIS, LYON], run(480), { week: "2027-03-15" })],
      ["it", file("IT", [PARIS, LYON], run(480), { week: "2027-04-05" })],
    ]));
    expect(repeats).toBe(7);
  });

  it("counts the Maple Leaf once, though its two railways time it differently on the way", () => {
    const stops: [string, number, number][] = [["Toronto", 43.645, -79.381], ["Aldershot", 43.313, -79.856], ["Niagara Falls", 43.109, -79.063], ["Buffalo", 42.878, -78.874], ["New York", 40.751, -73.994]];
    const listing = (railway: string, kind: string, times: number[], number: string) => file(kind === "Maple Leaf" ? "US" : "CA", stops, [[railway, kind, [0, 1, 2, 3, 4], times, [[500, 127, number]]]]);
    const m = (last: number) => merge(new Map([
      ["ca", listing("VIA Rail", "VIA Rail", [0, 0, 60, 62, 120, 180, 230, 240, 740, 740], "97")],
      ["us", listing("Amtrak", "Maple Leaf", [0, 0, 66, 68, 130, 190, 245, 255, last, last], "64")],
    ])).repeats;
    expect(m(760)).toBe(7);
  });

  it("counts a train once when one source ends it where the other's waits and goes on", () => {
    const { trains } = merge(new Map([
      ["fr", file("FR", [PARIS, LYON, TURIN], [["DB", "ICE", [0, 1, 2], [0, 0, 106, 112, 300, 300], [[376, 126, "9551"]]]])],
      ["de", file("DE", [PARIS, LYON], [["SNCF", "TGV", [0, 1], [0, 0, 106, 106], [[376, 127, ""]]]])],
    ]));
    expect(trains.map((t) => [t.feed, t.days])).toEqual([["fr", 126], ["de", 1]]);
  });

  it("keeps apart a train that comes in as another leaves", () => {
    const [antwerp, breda, rotterdam]: [string, number, number][] = [["Antwerpen-Centraal", 51.217, 4.421], ["Breda", 51.595, 4.78], ["Rotterdam Centraal", 51.925, 4.469]];
    // Each comes into Breda and Rotterdam at the minute the other leaves or ends.
    const { trains } = merge(new Map([
      ["be", file("BE", [antwerp!, breda!, rotterdam!], [["SNCB", "EC", [0, 1, 2], [0, 0, 30, 35, 58, 58], [[600, 96, "9229"]]]])],
      ["nl", file("NL", [breda!, rotterdam!], [["NS", "Intercity", [0, 1], [0, 0, 28, 28], [[630, 96, "3526"]]]])],
    ]));
    expect(trains).toHaveLength(2);
  });

  it("keeps apart two railways' trains that leave together", () => {
    const run = (railway: string, last: number): TrainRow[] => [[railway, railway, [0, 1, 2], [0, 0, 120, 122, last, last], [[480, 127, ""]]]];
    expect(merge(new Map([["it", file("IT", [PARIS, LYON, TURIN], run("Trenitalia", 300))], ["italo", file("IT", [PARIS, LYON, TURIN], run("Italo", 310))]])).trains).toHaveLength(1 + 1);
  });

  it("keeps apart two trains of one number in Great Britain", () => {
    const EUSTON: [string, number, number] = ["London Euston", 51.528, -0.134];
    expect(merge(new Map([["gb", file("GB", [PARIS, EUSTON, LYON], [["A", "A", [0, 1], [0, 0, 160, 160], [[600, 127, "1A20"]]], ["A", "A", [1, 2], [0, 0, 160, 160], [[780, 127, "1A20"]]]])]])).joined).toBe(0);
  });

  const BERLIN: [string, number, number] = ["Berlin Hbf", 52.525, 13.369];
  const SCHANDAU: [string, number, number] = ["Bad Schandau", 50.918, 14.139];
  const DECIN: [string, number, number] = ["Děčín hl.n.", 50.773, 14.201];
  const PRAGUE: [string, number, number] = ["Praha hl.n.", 50.083, 14.436];

  it("joins a train cut at a border, across midnight too", () => {
    const { trains, joined } = merge(new Map([
      ["de", file("DE", [BERLIN, DECIN], [["DB", "RJ", [0, 1], [0, 0, 160, 160], [[1300, 1, ""]]]])],
      ["cz", file("CZ", [DECIN, PRAGUE], [["ČD", "RJ", [0, 1], [0, 0, 90, 90], [[25, 2, "171"]]]])],
    ]));
    expect(joined).toBe(1);
    expect(trains).toHaveLength(1);
    expect(trains[0]).toMatchObject({ days: 1, number: "171", railway: "DB" });
    expect(trains[0]!.calls.map((c) => c.arrives - trains[0]!.calls[0]!.leaves)).toEqual([0, 160, 255]);
  });

  it("joins halves that both list the stretch across the border", () => {
    const { trains } = merge(new Map([
      ["cz", file("CZ", [PRAGUE, DECIN, SCHANDAU], [["ČD", "RJ", [0, 1, 2], [0, 0, 90, 94, 110, 110], [[600, 127, "170"]]]])],
      ["de", file("DE", [DECIN, SCHANDAU, BERLIN], [["DB", "RJ", [0, 1, 2], [0, 0, 16, 18, 160, 160], [[694, 127, ""]]]])],
    ]));
    expect(trains).toHaveLength(1);
    expect(trains[0]!.calls).toHaveLength(4);
  });

  it("doesn't join two trains that only meet", () => {
    const meet = (kind: string, station: [string, number, number]) => merge(new Map([
      ["de", file("DE", [BERLIN, station], [["DB", "ICE", [0, 1], [0, 0, 160, 160], [[600, 127, ""]]]])],
      ["cz", file("CZ", [station, PRAGUE], [["ČD", kind, [0, 1], [0, 0, 90, 90], [[765, 127, "5"]]]])],
    ])).joined;
    expect(meet("ICE", DECIN)).toBe(7);
    expect(meet("R", DECIN)).toBe(0);
    expect(meet("ICE", ["Leipzig Hbf", 51.345, 12.382])).toBe(0);
  });

  it("counts trains between towns, coupled ones once", () => {
    const m = merge(new Map([["fr", file("FR", [PARIS, LYON], [["SNCF", "TGV", [0, 1], [0, 0, 120, 120], [[480, 127, "1"], [480, 31, "2"], [540, 1, "3"]]]])]]));
    expect(between(m, new Set([0]), new Set([1])).get("SNCF")).toEqual({ week: 8, fastest: 120 });
    expect(between(m, new Set([1]), new Set([0])).size).toBe(0);
  });
});

describe("gates", () => {
  const with_ = (n: number, days = 127, railway = "A") => file("FR", [PARIS, LYON], [[railway, "a", [0, 1], [0, 0, 9, 9], Array.from({ length: n }, (_, i) => [i, days, String(i)])]]);

  it("holds back a file that lost or gained too many trains", () => {
    expect(problems(with_(100))).toEqual([]);
    expect(problems(with_(100), with_(110))).toEqual([]);
    expect(problems(with_(80), with_(100))[0]).toMatch(/80% of last time's 700/);
    expect(problems(with_(150), with_(100))).toHaveLength(1);
    expect(problems(with_(0))).toEqual(["it has no trains"]);
  });

  it("holds back a file with a day missing, or a railway gone", () => {
    expect(problems(with_(100, 63))[0]).toMatch(/quietest day has 0/);
    const two = { ...with_(100), trains: [...with_(100).trains, ...with_(12, 127, "B").trains] };
    expect(problems(with_(100), two)[0]).toMatch(/^B's 0 trains/);
  });

  it("checks routes that are known", () => {
    const m = merge(new Map([["fr", with_(10)]]));
    const known = (week: [number, number], minutes: [number, number]) => wrongRoutes(m, ["Paris, FR", "Lyon, FR"], [{ from: "Paris, FR", to: "Lyon, FR", week, minutes, feeds: ["fr"] }], new Set(["fr"]));
    expect(known([50, 90], [5, 15])).toEqual([]);
    expect(known([90, 100], [5, 15])).toHaveLength(1);
    expect(known([50, 90], [20, 30])).toHaveLength(1);
  });
});

describe("Great Britain", () => {
  const schedule = (over: Partial<Schedule>): Schedule => ({
    CIF_train_uid: "A1", CIF_stp_indicator: "P", schedule_days_runs: "1111100", schedule_start_date: "2026-12-13", schedule_end_date: "2027-05-15", atoc_code: "GR", train_status: "P",
    schedule_segment: { signalling_id: "1S05", CIF_train_category: "XX", schedule_location: [{ tiploc_code: "KNGX", public_departure: "2300" }, { tiploc_code: "PASS" }, { tiploc_code: "YORK", public_arrival: "0055", public_departure: "0057" }, { tiploc_code: "EDINBUR", public_arrival: "0330H" }] },
    ...over,
  });
  const stations = stationsFrom('ATCOCode,CommonName,Longitude,Latitude\r\n9100KNGX,London Kings Cross Rail Station,-0.12,51.53\r\n9100YORK,"York, Rail Station",-1.09,53.96\r\n9100EDINBUR,Edinburgh Rail Station,-3.19,55.95\r\n');

  it("lays changes and cancellations over the timetable", () => {
    const changed = schedule({ CIF_stp_indicator: "O", schedule_days_runs: "0010000", schedule_start_date: "2027-01-13", schedule_end_date: "2027-01-13" });
    const off = schedule({ CIF_stp_indicator: "C", schedule_days_runs: "0100000", schedule_start_date: "2027-01-12", schedule_end_date: "2027-01-12" });
    const base = schedule({});
    expect(overlay([base, off, changed], "2027-01-11")).toEqual([{ schedule: changed, days: 0b100 }, { schedule: base, days: 0b11001 }]);
    expect(daysOf(schedule({ schedule_end_date: "2027-01-12" }), "2027-01-11")).toBe(0b11);
  });

  it("reads times past midnight and skips where it only passes", () => {
    const train = toTrain(schedule({}), 1, stations, new Set())!;
    expect(train).toMatchObject({ railway: "LNER", number: "1S05" });
    expect(train.stops.map((s) => [s.arrives, s.leaves])).toEqual([[1380, 1380], [1495, 1497], [1650, 1650]]);
    expect(stations.get("KNGX")!.name).toBe("London Kings Cross");
  });

  it("leaves out buses and operators that aren't here", () => {
    expect(toTrain(schedule({ train_status: "B" }), 1, stations, new Set())).toBeUndefined();
    expect(toTrain(schedule({ atoc_code: "LO" }), 1, stations, new Set())).toBeUndefined();
  });
});

describe("names", () => {
  it("writes Greek stations in Latin letters, and railways as people know them", () => {
    expect(latin("Λάρισα")).toBe("Larisa");
    expect(latin("Λεπτοκαρυά")).toBe("Leptokarya");
    expect(latin("Μπράλος")).toBe("Bralos");
    expect(latin("Lyon")).toBe("Lyon");
    expect(railwayName("DB Fernverkehr AG")).toBe("Deutsche Bahn");
  });

  const division = (subtype: string, name: string, en: string | null = null, population: number | null = null, country = "DE"): Division => ({ id: name, subtype, name, en, country, region: null, population, path: [] });

  it("finds the town, not the district", () => {
    const koeln = [division("region", "Nordrhein-Westfalen", "North Rhine-Westphalia", 18e6), division("county", "Köln", "Cologne", 1_097_519), division("locality", "Innenstadt", null, 127_813)];
    expect(townOf(["Köln Hbf"], 50.943, 6.959, koeln, "DE").slice(2)).toEqual(["Cologne", "North Rhine-Westphalia", "DE", ["Köln"]]);
    expect(townOf(["Praha-Holešovice"], 50.11, 14.44, [division("region", "Praha", "Prague", 1_397_880, "CZ")], "CZ")[2]).toBe("Prague");
    expect(townOf(["Connolly"], 53.35, -6.25, [division("locality", "Dublin", "Dublin", 588_233, "IE")], "IE")[2]).toBe("Dublin");
    const frankfurt = [division("region", "Hessen", "Hesse", 6e6), division("county", "Frankfurt am Main", "Frankfurt", 756_021), division("locality", "Gallus", null, 30_000)];
    expect(townOf(["Francfort sur le Main"], 50.107, 8.662, frankfurt, "DE")[2]).toBe("Frankfurt");
    expect(townOf(["Київ-Пасажирський"], 50.44, 30.49, [division("region", "Київ", "Kyiv", 2.9e6, "UA")], "UA")[2]).toBe("Kyiv");
    expect(townOf(["Rosenheim-Land"], 47.8, 12.1, [division("county", "Landkreis Rosenheim", null, 260_000)], "DE")[2]).toBe("Rosenheim-Land");
    expect(townOf(["Hauptbahnhof"], 48.785, 9.183, [division("locality", "Stuttgart-Mitte", null, 21_230), division("county", "Stuttgart")], "DE")[2]).toBe("Stuttgart");
    expect(townOf(["East Perth"], -31.944, 115.877, [division("locality", "East Perth", null, 10_000, "AU")], "AU")[2]).toBe("Perth");
    expect(stationTown(`X${" amtrak station".repeat(500)}`)).toBe("X");
    expect(townOf(["Geilo stasjon"], 60.5, 8.2, [division("county", "Hol", null, 4500, "NO")], "NO")[2]).toBe("Geilo");
  });
});

describe("a feed", () => {
  const feed: Feed = { id: "t", country: "FR", url: "", license: "", source: "", kind: (t) => (t.short === "IC" ? "IC" : undefined) };

  it("is read from its archive into a file", async () => {
    const root = mkdtempSync(join(tmpdir(), "feed-"));
    const from = join(root, "in");
    mkdirSync(from);
    const files: Record<string, string> = {
      "agency.txt": "agency_id,agency_name,agency_timezone\n1,SNCF,Europe/Paris\n",
      "routes.txt": "route_id,agency_id,route_short_name,route_long_name,route_type\nr,1,IC,,2\nb,1,IC,,3\nl,1,TER,,2\n",
      "trips.txt": "route_id,service_id,trip_id,trip_short_name\nr,w,t1,101\nr,x,t2,101\nb,w,bus,\nl,w,local,\n",
      "stops.txt": "stop_id,stop_name,stop_lat,stop_lon,parent_station\nP,Paris,48.84,2.37,\nP1,Paris 1,48.84,2.37,P\nL,\"Lyon, Part Dieu\",45.76,4.86,\n",
      "stop_times.txt": ["t1", "t2", "bus", "local"].map((t) => `${t},08:00:00,08:00:00,P1,2\n${t},10:00:00,10:00:00,L,10\n`).join("").replace(/^/, "trip_id,arrival_time,departure_time,stop_id,stop_sequence\n"),
      // One runs on weekdays but not on the 13th, the other only on the 16th.
      "calendar.txt": "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nw,1,1,1,1,1,0,0,20260101,20271231\n",
      "calendar_dates.txt": "service_id,date,exception_type\nw,20270113,2\nx,20270116,1\n",
    };
    for (const [name, text] of Object.entries(files)) writeFileSync(join(from, name), text);
    execFileSync("zip", ["-qj", join(root, "t.zip"), ...Object.keys(files).map((name) => join(from, name))]);
    const c = await openFeed(join(root, "t.zip"), join(root, "out"));
    const { count, until } = await weeksOf(c, ["2027-01-11", "2027-01-18"]);
    // The local train is counted here too.
    expect([...count.values()]).toEqual([9, 10]);
    expect(until).toBe("2027-12-31");
    const { file: out } = pack(feed, await readWeek(c, feed, "2027-01-11"), "2027-01-11", "2026-12-30", () => "FR");
    c.closeSync();
    expect(out.stations).toEqual([["Lyon, Part Dieu", 45.76, 4.86, 0], ["Paris", 48.84, 2.37, 0]]);
    expect(out.trains).toEqual([["SNCF", "IC", [1, 0], [0, 0, 120, 120], [[480, 0b111011, "101"]]]]);
  });

  it("can't run SQL from the names of its columns", async () => {
    const root = mkdtempSync(join(tmpdir(), "feed-"));
    const made = join(root, "made.csv");
    writeFileSync(join(root, "routes.txt"), `route_id,"x""), '') as a from range(1); copy (select 1) to '${made}'; --"\nr,1\n`);
    execFileSync("zip", ["-qj", join(root, "t.zip"), join(root, "routes.txt")]);
    const c = await openFeed(join(root, "t.zip"), join(root, "out"));
    c.closeSync();
    expect(existsSync(made)).toBe(false);
  });

  it("has its own id", () => {
    expect(new Set(FEEDS.map((f) => f.id)).size).toBe(FEEDS.length);
  });
});

describe("the committed data", () => {
  const data = join(import.meta.dirname, "../../data");
  const files = new Map(readdirSync(join(data, "trains")).map((name) => [name.slice(0, -5), JSON.parse(readFileSync(join(data, "trains", name), "utf8")) as TrainsFile]));
  const { stations } = JSON.parse(readFileSync(join(data, "stations.json"), "utf8")) as StationsFile;
  const spots = new Set(stations.map((s) => spotKey(s[0], s[1])));

  it("only has rows that hold together", () => {
    const ids = new Set([...FEEDS.map((f) => f.id), "gb"]);
    for (const [id, file] of files) {
      expect(ids.has(id), id).toBe(true);
      expect(mondayOf(file.week), id).toBe(file.week);
      const wrong = file.trains.filter(([railway, kind, stops, times, runs, use]) => !railway || !kind || stops.length < 2 || times.length !== 2 * stops.length || (use && use.length !== stops.length) || !runs.length
        || stops.some((s) => !file.stations[s]) || times.some((t, i) => i && t < times[i - 1]!) || runs.some(([leaves, days]) => !Number.isInteger(leaves) || days < 1 || days > 127));
      expect(wrong, id).toEqual([]);
      expect(file.stations.filter(([name, lat, lon]) => !name || !spots.has(spotKey(lat, lon))), id).toEqual([]);
    }
  });

  it("has a country and a town for every station", () => {
    expect(stations.filter(([, , town, , country]) => !town || !/^[A-Z]{2}$/.test(country))).toEqual([]);
  });
});

it("a British station is in the town it is named for, and never in the county in brackets", () => {
  const town = (name: string, around: Parameters<typeof townOf>[3] = []) => townOf([name], 52, -2, around, "GB")[2];
  expect(["Glasgow Queen Street Low Level", "Exeter St Davids", "Worcestershire Parkway", "London Bridge", "Haymarket", "Cambridge"].map((n) => town(n))).toEqual(["Glasgow", "Exeter", "Worcester", "London", "Edinburgh", "Cambridge"]);
  expect(town("Newtown (Powys)", [{ id: "p", subtype: "county", name: "Powys", country: "GB" } as Parameters<typeof townOf>[3][number]])).toBe("Newtown");
  expect(["Stratford-upon-Avon", "London Road (Guildford)", "Hythe (Essex)"].map((n) => town(n))).toEqual(["Stratford-upon-Avon", "London Road", "Colchester"]);
});
