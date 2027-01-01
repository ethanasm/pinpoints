// Every saved hotel on one map. The programs and brands ticked elsewhere don't hide any of them.
import { useLocalSearchParams } from "expo-router";
import { useMemo } from "react";
import type { Hotel } from "../../../../web/src/data.ts";
import { byChain } from "../../../../web/src/filter.ts";
import { kindOf, type Saved } from "../../../../web/src/saved.ts";
import { hotels as count } from "../../../../web/src/text.ts";
import { HotelsView } from "../../../src/hotels.tsx";
import { useFound, useKept, useUnread } from "../../../src/keep.ts";
import { useStore } from "../../../src/store.ts";
import { Say } from "../../../src/ui.tsx";

const NONE: Hotel[] = [];
const NOTHING: Saved[] = [];

export default function SavedHotels() {
  const { hotel } = useLocalSearchParams<{ hotel?: string }>();
  const { data } = useStore();
  const kept = useKept();
  const unread = useUnread();
  const found = useFound(data, kept ?? NOTHING);
  const looking = !kept || (found !== "failed" && kept.some(({ at }) => kindOf(at) === "hotels" && found.get(at) === undefined));
  const all = useMemo(() => (found === "failed" ? NONE : [...found.values()].filter((h) => h !== null).sort((a, b) => a.name.localeCompare(b.name))), [found]);
  const groups = useMemo(() => byChain(all).map(({ chain, hotels }) => ({ chain, data: hotels })), [all]);
  return (
    <HotelsView name="Saved hotels" open={hotel} all={all} shown={all} whole={all} groups={groups} title={all.length ? `${count(all.length)} saved` : "Saved hotels"} sub=""
      say={found === "failed" ? <Say title="We couldn't read the hotels." /> : looking && !all.length ? <Say title="Loading hotels…" /> : !all.length && <Say title={unread ? "We couldn't read what you saved. Close Pinpoints and open it again." : "You have no saved hotels."} />} />
  );
}
