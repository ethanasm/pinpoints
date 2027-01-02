// The start screen of the Explore tab, where the app opens.
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo } from "react";
import { EXAMPLES, LEAD, START } from "../../../../web/src/explore/view.ts";
import { spotHit } from "../../../../web/src/flights/search.ts";
import { age, span } from "../../../../web/src/flights/words.ts";
import { HINT, showing } from "../../../src/explore/store.ts";
import { flightSource } from "../../../src/flights/store.ts";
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
  const hits = useMemo(() => (net ? EXAMPLES.flatMap((code) => net.spot(code) ?? []).map((spot) => spotHit(net, spot, "")) : []), [net]);
  return (
    <SideStart globe={GLOBES.flights} title="Where can you go?" text={LEAD} hint={HINT} onFind={() => router.push("/explore/find")} onAbout={() => router.push("/explore/about")}
      say={now === "failed" ? <Say title="We couldn't read the flights."><Button quiet onPress={() => void flightSource.load()}>Try again</Button></Say>
        : gone ? <Say title={`Flights are out of date. The last ones on this phone are from ${span(net.from, net.to)}, too long ago to go by. Newer ones download by themselves when you're online. Hotels and trains still work.`} /> : undefined}
      examples={[]} loading={now === "loading"}
      picks={hits.map((hit) => ({ key: hit.go.from, name: hit.title, right: hit.right, onPress: () => router.push(showing({ ...START, from: [hit.go.from] })) }))}
      foot={`Not affiliated with, or endorsed by, any airline or hotel company.${net ? ` Flights tracked ${span(net.from, net.to)}.` : ""} Contains information from adsb.lol, made available under the ODbL.`} />
  );
}
