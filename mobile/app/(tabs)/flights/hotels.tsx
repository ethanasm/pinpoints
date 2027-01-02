// The hotels near an airport, over the route they were opened from. Only the new look leads here.
import { useLocalSearchParams, useNavigation } from "expo-router";
import { useMemo } from "react";
import type { Filters } from "../../../../web/src/filter.ts";
import { listParam, readList, writeList } from "../../../src/list.ts";
import { PlaceView } from "../../../src/place.tsx";

export default function AirportHotels() {
  const { list = "", hotel } = useLocalSearchParams<{ list?: string; hotel?: string }>();
  const navigation = useNavigation();
  const { id, own } = useMemo(() => {
    const { id, filters } = readList(list);
    return { id, own: { filters, set: (to: Filters) => navigation.setParams(listParam(writeList(id, to)) as never) } };
  }, [list, navigation]);
  return <PlaceView key={id} id={id} open={hotel} own={own} />;
}
