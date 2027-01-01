// The start screen of the Flights tab.
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo } from "react";
import { FLIGHT_STILLS } from "../../../../shared/featured.ts";
import { examples, type Hit } from "../../../../web/src/flights/search.ts";
import { START } from "../../../../web/src/flights/view.ts";
import { age, count, span } from "../../../../web/src/flights/words.ts";
import { flightSource, showing } from "../../../src/flights/store.ts";
import { KIND_ICON, HINT } from "../../../src/flights/words.ts";
import { GLOBES } from "../../../src/globes.ts";
import { SideStart } from "../../../src/side/start.tsx";
import { Button, Say } from "../../../src/ui.tsx";

export default function Start() {
  const router = useRouter();
  const now = flightSource.use();
  useEffect(() => void flightSource.load(), []);
  useFocusEffect(useCallback(flightSource.takeNewer, []));
  const net = typeof now === "string" ? undefined : now.net;
  const gone = !!net && age(net.to) === "gone";
  const [tries, picks] = useMemo(() => [net ? examples(net) : [], FLIGHT_STILLS.flatMap((view) => {
    const [spot, airline] = [net?.spot(view.from), net?.airlines.get(view.airline)];
    // One that has stopped flying since the picture was drawn.
    if (!net || (!spot && !airline)) return [];
    const right = spot ? count(new Set(net.legs(spot).map((leg) => leg.to)).size, "destination") : count(net.whole(view.airline).routes.length, "route");
    return [{ view, name: spot?.label ?? airline!.name, right }];
  })], [net]);
  const open = (hit: Hit) => router.push(showing(hit.go));
  return (
    <SideStart globe={GLOBES.flights} title="Where can you fly nonstop?" text="Search an airline for its route map, an airport for everywhere it goes, or a route for who flies it." hint={HINT}
      onFind={() => router.push("/flights/find")} onAbout={() => router.push("/flights/about")}
      say={now === "failed" ? <Say title="We couldn't read the flights."><Button quiet onPress={() => void flightSource.load()}>Try again</Button></Say>
        : gone ? <Say title={`Flights are out of date. The last ones on this phone are from ${span(net.from, net.to)}, too long ago to go by. Newer ones download by themselves when you're online.`} /> : undefined}
      examples={tries.map((hit) => ({ icon: KIND_ICON[hit.kind], kind: hit.kind[0]!.toUpperCase() + hit.kind.slice(1), title: hit.title, onPress: () => open(hit) }))}
      loading={now === "loading"}
      picks={picks.map(({ view, name, right }) => ({ key: view.id, name, right, onPress: () => router.push(showing({ ...START, from: view.from, airline: view.airline })) }))}
      foot={`Not affiliated with, or endorsed by, any airline or hotel company.${net ? ` Flights tracked ${span(net.from, net.to)}.` : ""} Contains information from adsb.lol, made available under the ODbL.`} />
  );
}
