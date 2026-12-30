// The hotels closest to the phone.
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import type { Point } from "../../shared/geo.ts";
import { Data, type Hotel } from "../../web/src/data.ts";
import { isFiltered, matches, type Filters } from "../../web/src/filter.ts";
import { hotels as count } from "../../web/src/text.ts";
import { HotelsView } from "./hotels.tsx";
import { around, further, opening, type Around } from "./near.ts";
import type { Ready } from "./source.ts";
import { NO_FILTERS, setFilters, useStore } from "./store.ts";
import { Button, Round, Say } from "./ui.tsx";
import { useWhere } from "./where.ts";

const NONE: Hotel[] = [];

/** The hotels around, looking further out when the filters leave few. The last ones stay while it looks. */
function useAround(data: Ready<Data>, at: Point | undefined, filters: Filters, least: number) {
  const [found, setFound] = useState<Around | "loading" | "failed">("loading");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!(data instanceof Data) || !at) return;
    let gone = false;
    setBusy(true);
    around(at, least, (h) => matches(h, filters), (area) => data.hotelsIn(data.place(area)!))
      .then((all) => { if (!gone) setFound(all); }, (error: unknown) => { console.warn(error); if (!gone) setFound("failed"); })
      .finally(() => { if (!gone) setBusy(false); });
    return () => { gone = true; };
  }, [data, at, filters, least]);
  return { found: data === "failed" ? data : found, busy };
}

export function NearView({ open }: { open: string | undefined }) {
  const router = useRouter();
  const { data, filters } = useStore();
  const { where, again } = useWhere();
  const [least, setLeast] = useState(0);
  const at = where.state === "here" ? where.at : undefined;
  const { found, busy } = useAround(data, at, filters, least);
  const ready = typeof found !== "string";
  const all = ready ? found.hotels : NONE;
  const shown = useMemo(() => all.filter((h) => matches(h, filters)), [all, filters]);
  const whole = useMemo(() => (at && ready ? opening(at, shown) : []), [at, ready, shown]);
  const next = ready ? further(found.miles) : undefined;

  const settings = <Button onPress={() => void Linking.openSettings()}>Open Settings</Button>;
  const search = <Button quiet onPress={() => router.push("/find")}>Search for a place</Button>;
  const say = where.state === "refused" ? <Say title="Pinpoints isn't allowed to see where you are. You can change that in Settings, under Location. It works out what is close on your phone, and we never receive where you are.">{settings}{search}</Say>
    : where.state === "off" ? <Say title="Location Services are off on this iPhone. They are in Settings, under Privacy & Security.">{search}</Say>
    : where.state === "failed" ? <Say title="We couldn't find where you are."><Button onPress={again}>Try again</Button>{search}</Say>
    : where.state === "looking" ? <Say title="Finding where you are…" />
    : found === "loading" ? <Say title="Loading hotels…" />
    : found === "failed" ? <Say title="We couldn't read the hotels.">{search}</Say>
    : shown.length ? null
    : busy ? <Say title="Looking further away…" />
    : isFiltered(filters) ? <Say title={`None of what you picked is within ${found.miles} miles.`}><Button onPress={() => setFilters(NO_FILTERS)}>Show every program</Button></Say>
    : <Say title={`We know of no hotels within ${found.miles} miles.`}>{search}</Say>;
  return (
    <HotelsView name="Near me" open={open} all={all} shown={shown} filters={filters} whole={whole} me={at}
      title={at && ready ? `${count(shown.length)} within ${found.miles} miles` : "Hotels near me"}
      sub={!at || !shown.length ? "" : where.state === "here" && where.rough ? "Closest first, from roughly where you are" : "Closest first"}
      button={at && <Round icon="location.fill" label="Find where I am again" onPress={again} />}
      say={say} groups={[{ data: shown }]}
      foot={next ? <View style={s.foot}><Button quiet onPress={() => setLeast(next)}>{`Look within ${next} miles`}</Button></View> : undefined} />
  );
}

const s = StyleSheet.create({ foot: { paddingHorizontal: 20, paddingTop: 14 } });
