// Hotels on the map with the list over it, for a place and for what is near. The open hotel is part of the address.
import { useRouter } from "expo-router";
import { useCallback, useEffect, useState, type ReactElement, type ReactNode } from "react";
import { Pressable, SectionList, StyleSheet, Text, View } from "react-native";
import type { ChainId } from "../../shared/chains.ts";
import type { Point } from "../../shared/geo.ts";
import type { Hotel } from "../../web/src/data.ts";
import { chainName, type Filters } from "../../web/src/filter.ts";
import { hotelItem, type Item } from "../../web/src/saved.ts";
import { brandAndChain, hotels as count, missingBrand } from "../../web/src/text.ts";
import { FilterMenu, type Menu } from "./filters.tsx";
import { Heart } from "./heart.tsx";
import { HotelCard } from "./hotel.tsx";
import { HotelMap } from "./map.tsx";
import { label, programLabel } from "./mine.ts";
import { miles, milesTo } from "./near.ts";
import { MAP_CREDIT, SheetHead, Stage, useListEnd } from "./stage.tsx";
import { useMine } from "./store.ts";
import { C, T } from "./theme.ts";
import { Pill, Round, Swatch } from "./ui.tsx";

export interface Group {
  /** Left out for a list that isn't by program. */
  chain?: ChainId;
  data: Hotel[];
}

interface Props {
  name: string;
  /** The id of the open hotel. */
  open: string | undefined;
  /** Every hotel here, and those that the filters let through. */
  all: Hotel[];
  shown: Hotel[];
  /** Left out for a list that is as it is: nothing to filter, and no other place to change to. */
  filters?: Filters;
  /** What the map opens on. */
  whole: Point[];
  turn?: number;
  /** What the filters offer, where that is more than the hotels here, and what to call it. */
  offer?: { hotels: Hotel[]; unit: string } | undefined;
  /** Called when a filter opens. */
  onMenu?: () => void;
  /** Where the phone is. Each hotel then says how far it is. */
  me?: Point | undefined;
  title: string;
  sub: string;
  /** A button beside the title of the list. */
  button?: ReactNode;
  /** What the heart beside it saves. */
  item?: Item | undefined;
  /** Shown in place of the list. */
  say: ReactNode;
  groups: Group[];
  foot?: ReactElement | undefined;
}

export function HotelsView({ name, open, all, shown, filters, whole, turn, offer, onMenu, me, title, sub, button, item, say, groups, foot }: Props) {
  const router = useRouter();
  const own = useMine();
  const end = useListEnd();
  const hotel = open ? all.find((h) => h.id === open) : undefined;
  const [group, setGroup] = useState<Hotel[]>();
  const [menu, setMenu] = useState<Menu>("");
  const [stop, setStop] = useState(1);
  // Its pin then stands for more or fewer hotels.
  useEffect(() => setGroup(undefined), [filters]);
  useEffect(() => {
    setGroup((was) => (was?.every((h) => shown.includes(h)) ? was : undefined));
    // A hotel that the filters now hide closes, as its pin is gone. One that isn't here at all does too, or it would open by itself later.
    if (open && all.length && !shown.some((h) => h.id === open)) router.setParams({ hotel: undefined });
  }, [shown]);

  const pick = useCallback((h: Hotel | undefined) => {
    router.setParams({ hotel: h?.id });
    // The map is the point of opening a hotel from a long list.
    if (h) setStop((at) => Math.max(1, at));
  }, [router]);
  const showGroup = useCallback((hotels: Hotel[]) => {
    pick(undefined);
    setGroup(hotels);
    setStop(1);
  }, [pick]);

  const show = (which: Menu) => { onMenu?.(); setMenu(which); };
  const row = (h: Hotel, whose: boolean) => {
    const away = me && miles(milesTo(me, h));
    return (
      <Pressable key={h.id} testID="row" accessibilityRole="button" onPress={() => pick(h)} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.hover }]}>
        <View style={s.words}>
          <Text style={T.bold}>{h.name}</Text>
          {whose ? <View style={s.who}><Swatch chain={h.chain} /><Text style={T.sub}>{brandAndChain(h)}</Text></View> : !!missingBrand(h) && <Text style={T.sub}>{missingBrand(h)}</Text>}
        </View>
        {!!away && <Text style={T.bold} accessibilityLabel={`${away} miles away`}>{away} mi</Text>}
      </Pressable>
    );
  };
  return (
    <>
      <Stage name={name} hint="Change the place" onFind={filters && (() => router.push("/find"))} at={stop} onStop={setStop} credit={whole.length ? MAP_CREDIT : ""}
        // It waits for the hotels, so that it opens in the right spot.
        map={(top, bottom) => !!whole.length && <HotelMap hotels={shown} whole={whole} {...(turn !== undefined && { turn })} me={me} picked={hotel} top={top} bottom={bottom} onHotel={pick} onGroup={showGroup} />}
        pills={filters && !!all.length && (
          <>
            <Pill on={!!filters.chains.size} onPress={() => show("chain")}>{programLabel(filters.chains, own)}</Pill>
            <Pill on={!!filters.brands.size} onPress={() => show("brand")}>{label("Brand", [...filters.brands].map((key) => key.slice(key.indexOf("/") + 1)))}</Pill>
          </>
        )}
        head={(
          <SheetHead title={hotel ? hotel.name : group ? `${count(group.length)} around here` : title} sub={hotel || group ? "" : sub}
            back={hotel ? { name: group ? `${count(group.length)} around here` : name, onPress: () => pick(undefined) } : group && { name, onPress: () => setGroup(undefined) }}>
            {hotel && <Heart item={hotelItem(hotel)} />}
            {hotel || group ? <Round icon="xmark" label="Close" onPress={() => (hotel ? pick(undefined) : setGroup(undefined))} /> : <>{button}{item && <Heart item={item} />}</>}
          </SheetHead>
        )}>
        {hotel ? <HotelCard hotel={hotel} away={me && `${miles(milesTo(me, hotel))} miles from you, in a straight line`} />
          : group ? <SectionList sections={[{ data: group }]} keyExtractor={(h) => h.id} renderItem={({ item }) => row(item, true)} contentContainerStyle={end} />
          : say || (
            <SectionList<Hotel, Group> sections={groups} keyExtractor={(h) => h.id} renderItem={({ item, section }) => row(item, !section.chain)} contentContainerStyle={end} initialNumToRender={14} ListFooterComponent={foot}
              renderSectionHeader={({ section: { chain, data } }) => (chain ? <View style={s.chain}><Text accessibilityRole="header" style={[T.part, s.chainName]}>{chainName(chain)}</Text><Text style={T.sub}>{data.length.toLocaleString("en-US")}</Text></View> : null)} />
          )}
      </Stage>
      {filters && <FilterMenu menu={menu} all={offer?.hotels ?? all} unit={offer?.unit} filters={filters} shown={shown.length} onClose={() => setMenu("")} />}
    </>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingHorizontal: 20, paddingVertical: 9 },
  words: { flex: 1, gap: 2 },
  who: { flexDirection: "row", alignItems: "center", gap: 7 },
  chain: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 20, paddingVertical: 8, backgroundColor: C.panel },
  chainName: { flex: 1 },
});
