// The start screen of the Flights tab.
import { useFocusEffect, useRouter } from "expo-router";
import type { SFSymbol } from "expo-symbols";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FLIGHT_STILLS } from "../../../../shared/featured.ts";
import type { Net } from "../../../../web/src/flights/net.ts";
import { stillOf } from "../../../../web/src/flights/page.ts";
import { examples, type Hit } from "../../../../web/src/flights/search.ts";
import { START } from "../../../../web/src/flights/view.ts";
import { age, count, span } from "../../../../web/src/flights/words.ts";
import { flightSource, showing } from "../../../src/flights/store.ts";
import { KIND_ICON, HINT } from "../../../src/flights/words.ts";
import { SideStart, Tile, type Drawing } from "../../../src/side/start.tsx";
import { MAP_CREDIT } from "../../../src/stage.tsx";
import { Button, Say } from "../../../src/ui.tsx";

// Metro needs each one spelled out.
const STILLS: Record<string, number> = {
  "fly-sfo": require("../../../../web/public/places/fly-sfo.webp") as number,
  "fly-united": require("../../../../web/public/places/fly-united.webp") as number,
  "fly-lhr": require("../../../../web/public/places/fly-lhr.webp") as number,
  "fly-lufthansa": require("../../../../web/public/places/fly-lufthansa.webp") as number,
  "fly-hnd": require("../../../../web/public/places/fly-hnd.webp") as number,
  "fly-sin": require("../../../../web/public/places/fly-sin.webp") as number,
};

/** The routes over each still, worked out one at a time so that the screen never waits for all of them. */
function useDrawings(net: Net | undefined): Record<string, Drawing> {
  const [made, setMade] = useState<{ net: Net | undefined; all: Record<string, Drawing> }>({ net: undefined, all: {} });
  useEffect(() => {
    if (!net) return;
    const next = made.net === net ? FLIGHT_STILLS.find((v) => !made.all[v.id]) : FLIGHT_STILLS[0];
    if (!next) return;
    const timer = setTimeout(() => setMade((was) => ({ net, all: { ...(was.net === net && was.all), [next.id]: stillOf(net, next) } })), 20);
    return () => clearTimeout(timer);
  }, [net, made]);
  return made.net === net ? made.all : {};
}

export default function Start() {
  const router = useRouter();
  const now = flightSource.use();
  useEffect(() => void flightSource.load(), []);
  useFocusEffect(useCallback(flightSource.takeNewer, []));
  const net = typeof now === "string" ? undefined : now.net;
  const drawings = useDrawings(net);
  const gone = !!net && age(net.to) === "gone";
  const [tries, tiles] = useMemo(() => [net ? examples(net) : [], FLIGHT_STILLS.flatMap((view) => {
    const [spot, airline] = [net?.spot(view.from), net?.airlines.get(view.airline)];
    // One that has stopped flying since the picture was drawn.
    if (!net || (!spot && !airline)) return [];
    const right = spot ? count(new Set(net.legs(spot).map((leg) => leg.to)).size, "destination") : count(net.whole(view.airline).routes.length, "route");
    return [{ view, name: spot?.label ?? airline!.name, right }];
  })], [net]);
  const open = (hit: Hit) => router.push(showing(hit.go));
  return (
    <SideStart title="Where can you fly nonstop?" text="Search an airline for its route map, an airport for everywhere it goes, or a route for who flies it." hint={HINT}
      onFind={() => router.push("/flights/find")} onAbout={() => router.push("/flights/about")}
      say={now === "failed" ? <Say title="We couldn't read the flights."><Button quiet onPress={() => void flightSource.load()}>Try again</Button></Say>
        : gone ? <Say title={`Flights are out of date. The last ones on this phone are from ${span(net.from, net.to)}, too long ago to go by. Newer ones download by themselves when you're online.`} /> : undefined}
      examples={tries.map((hit) => ({ icon: KIND_ICON[hit.kind] satisfies SFSymbol, kind: hit.kind[0]!.toUpperCase() + hit.kind.slice(1), title: hit.title, onPress: () => open(hit) }))}
      loading={now === "loading"}
      tiles={tiles.map(({ view, name, right }) => <Tile key={view.id} image={STILLS[view.id]!} name={name} right={right} drawing={drawings[view.id]} wide={!!view.airline} onPress={() => router.push(showing({ ...START, from: view.from, airline: view.airline }))} />)}
      foot={`Not affiliated with, or endorsed by, any airline or hotel company.${net ? ` Flights tracked ${span(net.from, net.to)}.` : ""} Contains information from adsb.lol, made available under the ODbL. Maps: ${MAP_CREDIT}.`} />
  );
}
