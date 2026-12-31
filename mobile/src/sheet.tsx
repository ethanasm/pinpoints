// The panel over the map. Drag its top, or tap the handle, to show more of the list or more of the map.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, PanResponder, Pressable, StyleSheet, View, useAnimatedValue } from "react-native";
import { RADIUS } from "../../shared/look.ts";
import { still } from "./motion.ts";
import { C, T } from "./theme.ts";

interface Props {
  /** The distance from the top of the screen at each stop, highest first. */
  stops: [number, number, number];
  at: number;
  onStop: (stop: number) => void;
  height: number;
  head: ReactNode;
  children: ReactNode;
}

const nearest = (stops: number[], y: number) => stops.reduce((best, stop, i) => (Math.abs(stop - y) < Math.abs(stops[best]! - y) ? i : best), 0);

export function Sheet({ stops, at, onStop, height, head, children }: Props) {
  const top = useAnimatedValue(stops[at]!);
  // While it moves it is as tall as it can be, so that no map shows under it.
  const [moving, setMoving] = useState(false);
  const now = useRef({ stops, at, onStop });
  now.current = { stops, at, onStop };
  const settle = (stop: number) => {
    if (still()) { top.setValue(now.current.stops[stop]!); setMoving(false); return; }
    setMoving(true);
    Animated.spring(top, { toValue: now.current.stops[stop]!, useNativeDriver: false, bounciness: 0, speed: 18 }).start(({ finished }) => { if (finished) setMoving(false); });
  };
  useEffect(() => settle(at), [at, ...stops]);
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, { dy, dx }) => Math.abs(dy) > 6 && Math.abs(dy) > Math.abs(dx),
    onPanResponderGrant: () => setMoving(true),
    onPanResponderMove: (_, { dy }) => {
      const { stops: all, at: from } = now.current;
      top.setValue(Math.min(all[2], Math.max(all[0], all[from]! + dy)));
    },
    onPanResponderEnd: (_, { dy, vy }) => {
      const { stops: all, at: from, onStop: tell } = now.current;
      // A flick goes one stop further than where it was let go.
      const stop = nearest(all, all[from]! + dy + vy * 180);
      if (stop === from) settle(stop);
      else tell(stop);
    },
    onPanResponderTerminate: () => settle(now.current.at),
  }), []);
  return (
    <Animated.View style={[s.sheet, T.shadow, { top, height: height - (moving ? stops[0] : stops[at]!) }]}>
      <View {...pan.panHandlers}>
        <Pressable accessibilityRole="button" accessibilityLabel={at === 0 ? "Show more of the map" : "Show more of the list"} hitSlop={8} onPress={() => onStop(at === 0 ? 1 : at - 1)} style={s.grip}><View style={s.handle} /></Pressable>
        {head}
      </View>
      <View style={s.body}>{children}</View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  sheet: { position: "absolute", left: 0, right: 0, borderTopLeftRadius: RADIUS.panel, borderTopRightRadius: RADIUS.panel, backgroundColor: C.panel },
  grip: { alignSelf: "center", paddingHorizontal: 40, paddingTop: 8, paddingBottom: 6 },
  handle: { width: 38, height: 5, borderRadius: 3, backgroundColor: C.edge, opacity: 0.55 },
  body: { flex: 1 },
});
