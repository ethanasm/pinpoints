// Every saved hotel on one map. The programs and brands ticked elsewhere don't hide any of them.
import { useLocalSearchParams } from "expo-router";
import { useMemo } from "react";
import type { Hotel } from "../../../../web/src/data.ts";
import { byChain } from "../../../../web/src/filter.ts";
import { hotels as count } from "../../../../web/src/text.ts";
import { HotelsView } from "../../../src/hotels.tsx";
import { useFound, useKept } from "../../../src/keep.ts";
import { useStore } from "../../../src/store.ts";
import { Say } from "../../../src/ui.tsx";

const NONE: Hotel[] = [];

export default function SavedHotels() {
  const { hotel } = useLocalSearchParams<{ hotel?: string }>();
  const { data } = useStore();
  const found = useFound(data, useKept());
  const all = useMemo(() => (typeof found === "string" ? NONE : [...found.values()].sort((a, b) => a.name.localeCompare(b.name))), [found]);
  const groups = useMemo(() => byChain(all).map(({ chain, hotels }) => ({ chain, data: hotels })), [all]);
  return (
    <HotelsView name="Saved hotels" open={hotel} all={all} shown={all} whole={all} groups={groups} title={all.length ? `${count(all.length)} saved` : "Saved hotels"} sub=""
      say={found === "loading" ? <Say title="Loading hotels…" /> : found === "failed" ? <Say title="We couldn't read the hotels." /> : !all.length && <Say title="You have no saved hotels." />} />
  );
}
