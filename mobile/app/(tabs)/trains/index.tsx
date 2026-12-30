// The start screen of the Trains tab.
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo } from "react";
import { TRAIN_STILLS } from "../../../../shared/featured.ts";
import { coveredList, stillOf } from "../../../../web/src/trains/page.ts";
import { examples } from "../../../../web/src/trains/search.ts";
import { servicesOf } from "../../../../web/src/trains/service.ts";
import { START } from "../../../../web/src/trains/view.ts";
import { count } from "../../../../web/src/trains/words.ts";
import { SideStart, Tile, useDrawings } from "../../../src/side/start.tsx";
import { MAP_CREDIT } from "../../../src/stage.tsx";
import { outOfDate, showing, trainSource } from "../../../src/trains/store.ts";
import { HINT, KIND_ICON } from "../../../src/trains/words.ts";
import { Button, Say } from "../../../src/ui.tsx";

// Metro needs each one spelled out. Milan isn't here: Italy's own trains aren't in the app.
const PICTURES: Record<string, number> = {
  "train-paris": require("../../../../web/public/places/train-paris.webp") as number,
  "train-amtrak": require("../../../../web/public/places/train-amtrak.webp") as number,
  "train-db": require("../../../../web/public/places/train-db.webp") as number,
  "train-new-york": require("../../../../web/public/places/train-new-york.webp") as number,
  "train-korail": require("../../../../web/public/places/train-korail.webp") as number,
};
const STILLS = TRAIN_STILLS.filter((view) => PICTURES[view.id] !== undefined);

export default function Start() {
  const router = useRouter();
  const now = trainSource.use();
  useEffect(() => void trainSource.load(), []);
  useFocusEffect(useCallback(trainSource.takeNewer, []));
  const net = typeof now === "string" ? undefined : now.net;
  const drawings = useDrawings(net, STILLS, stillOf);
  const [tries, tiles] = useMemo(() => [net ? examples(net) : [], STILLS.flatMap((view) => {
    const [spot, company] = [net?.spot(view.from), net?.companies.get(view.company)];
    if (!net || (!spot && !company)) return [];
    const right = spot ? count(net.destinations(spot).length, "place") : count(servicesOf(net, view.company).length, "route");
    return [{ view, name: spot?.label ?? company!.name, right }];
  })], [net]);
  return (
    <SideStart title="Where can you go by train?" text="Search a train such as the Coast Starlight, a company for its routes, a city for everywhere it goes, or two cities for who runs between them." hint={HINT}
      onFind={() => router.push("/trains/find")} onAbout={() => router.push("/trains/about")}
      say={now === "failed" ? <Say title="We couldn't read the trains."><Button quiet onPress={() => void trainSource.load()}>Try again</Button></Say>
        : net && outOfDate(net) ? <Say title="Trains are out of date. The timetables on this phone are too old to go by. Newer ones download by themselves when you're online." /> : undefined}
      examples={tries.map((hit) => ({ icon: KIND_ICON[hit.kind], kind: hit.kind[0]!.toUpperCase() + hit.kind.slice(1), title: hit.title, onPress: () => router.push(showing(hit.go)) }))}
      loading={now === "loading"}
      tiles={tiles.map(({ view, name, right }) => <Tile key={view.id} image={PICTURES[view.id]!} name={name} right={right} drawing={drawings[view.id]} wide={false} onPress={() => router.push(showing({ ...START, from: view.from, company: view.company }))} />)}
      foot={`Not affiliated with, or endorsed by, any railway or hotel company.${net ? ` Long-distance trains in ${coveredList(net)}.` : ""} Maps: ${MAP_CREDIT}.`} />
  );
}
