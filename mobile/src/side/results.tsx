// The results screen of the Flights and Trains tabs: the routes on the map, and a list in sections.
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { Pressable, SectionList, Text, View } from "react-native";
import type { Item } from "../../../web/src/saved.ts";
import { Heart } from "../heart.tsx";
import { MAP_CREDIT, SheetHead, Stage, useListEnd } from "../stage.tsx";
import { C, GROW, T } from "../theme.ts";
import { LightBar } from "../ui.tsx";
import type { Scene } from "../../../web/src/side/scene.ts";
import { LineMap } from "./lines.tsx";
import { Head, Row, type RowWords } from "./rows.tsx";

/** A row, or something drawn its own way. */
export type Entry = { key: string } & ((RowWords & { onPress: () => void; draw?: undefined }) | { draw: () => ReactElement });
export interface Section {
  key: string;
  title: string;
  right?: string;
  data: Entry[];
}

interface Props {
  name: string;
  hint: string;
  action: string;
  /** Left out where there is nothing else to search for. */
  onFind?: () => void;
  pills: ReactNode;
  title: string;
  sub?: string;
  onClear?: (() => void) | undefined;
  /** What the heart saves. Left out for something not worth coming back to. */
  item?: Item | undefined;
  scene: Scene;
  curved: boolean;
  closest: number;
  /** Who the lines are from, before the map's own credits. */
  credit: string;
  onCredit: () => void;
  onPick: (id: string) => void;
  /** Changes when the list is of something else, so that it starts at the top. */
  list: string;
  before?: ReactElement | undefined;
  sections: Section[];
  after?: ReactElement | undefined;
}

export function Results({ name, hint, action, onFind, pills, title, sub, onClear, item, scene, curved, closest, credit, onCredit, onPick, list, before, sections, after }: Props) {
  const [stop, setStop] = useState(1);
  const end = useListEnd();
  const rows = useRef<SectionList<Entry, Section>>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    rows.current?.getScrollResponder()?.scrollTo({ y: 0, animated: false });
  }, [list]);
  return (
    <>
      {curved && <LightBar />}
      <Stage name={name} hint={hint} action={action} {...(onFind && { onFind })} pills={pills} at={stop} onStop={setStop} credit={`${credit}${MAP_CREDIT}`} onCredit={onCredit}
        map={(top, bottom) => <LineMap scene={scene} curved={curved} closest={closest} top={top} bottom={bottom} onPick={onPick} />}
        head={<SheetHead title={title} {...(sub && { sub })}>{onClear && <Pressable accessibilityRole="button" hitSlop={12} onPress={onClear}><Text maxFontSizeMultiplier={GROW} style={[T.bold, { color: C.deep }]}>Clear</Text></Pressable>}{item && <Heart item={item} />}</SheetHead>}>
        <SectionList<Entry, Section> ref={rows} sections={sections} keyExtractor={(item) => item.key} contentContainerStyle={end} initialNumToRender={12}
          ListHeaderComponent={before} ListFooterComponent={<View style={{ gap: 14 }}>{after}</View>}
          renderSectionHeader={({ section }) => (section.title ? <Head text={section.title} right={section.right} /> : null)}
          renderItem={({ item }) => { if (item.draw) return item.draw(); const { key: _, draw: __, ...row } = item; return <Row {...row} />; }} />
      </Stage>
    </>
  );
}
