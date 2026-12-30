// The live map: MapLibre and OpenFreeMap, as on the site. Everything else works without it.
import { Camera, Map as GlMap, Marker, type CameraRef, type MapRef, type StyleSpecification, type ViewStateChangeEvent } from "@maplibre/maplibre-react-native";
import { File, Paths } from "expo-file-system";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, View, useWindowDimensions, type NativeSyntheticEvent } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { CHAINS, chainColor } from "../../shared/chains.ts";
import type { Box, Point } from "../../shared/geo.ts";
import { BLANK, recolor, STYLE_URL } from "../../web/src/basemap.ts";
import type { Hotel } from "../../web/src/data.ts";
import { hotels as count } from "../../web/src/text.ts";
import { levelOf, MAX_ZOOM, Pins, viewOf, type Mix, type Pin } from "./cluster.ts";
import { glide } from "./motion.ts";
import { C, FONT } from "./theme.ts";

/** The style from the last time there was a connection, so that places seen before still show without one. */
const saved = new File(Paths.cache, "map-style.json");
/** As it was downloaded, so that new colours in the app reach it too. */
let text = "";
let known: StyleSpecification | undefined;
/** It is asked for once each time the app starts, in case it has changed. */
let asked = false;

const styled = (body: string) => recolor(JSON.parse(body) as Parameters<typeof recolor>[0]) as StyleSpecification;

function readSaved(): StyleSpecification | undefined {
  try {
    if (!saved.exists) return undefined;
    text = saved.textSync();
    return styled(text);
  } catch {
    text = "";
    return undefined;
  }
}

export function useMapStyle(): StyleSpecification {
  const [style, setStyle] = useState<StyleSpecification>(() => (known ??= readSaved()) ?? (BLANK as StyleSpecification));
  useEffect(() => {
    // It may have arrived for another map, since this one was drawn.
    if (known) setStyle(known);
    if (asked) return;
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const get = async () => {
      try {
        const response = await fetch(STYLE_URL);
        if (!response.ok) throw new Error(String(response.status));
        const body = await response.text();
        if (body !== text) {
          known = styled(body);
          text = body;
          try {
            saved.write(body);
          } catch (error) {
            console.warn(error);
          }
        }
        asked = true;
        if (!gone && known) setStyle(known);
      } catch (error) {
        console.warn(error);
        if (!gone) timer = setTimeout(get, 15_000);
      }
    };
    void get();
    return () => { gone = true; clearTimeout(timer); };
  }, []);
  return style;
}

/** One hotel. Its point is at the bottom, on the spot. */
const Drop = ({ color, big }: { color: string; big: boolean }) => (
  <Svg width={big ? 38 : 26} height={big ? 48 : 33} viewBox="-11 -26 22 28"><Path d="M0 0c-6-7.5-9-11-9-15.5a9 9 0 1 1 18 0C9-11 6-7.5 0 0z" fill={color} stroke={C.white} strokeWidth={1.6} /><Circle cy={-15.5} r={3.1} fill={C.white} /></Svg>
);

const R = 15;
const LENGTH = 2 * Math.PI * R;
/** Several hotels, ringed by each chain's share of them. */
function Ring({ mix, total, on }: { mix: Mix; total: number; on: boolean }) {
  let from = 0;
  const size = total > 999 ? 50 : 42;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} viewBox="-20 -20 40 40" style={StyleSheet.absoluteFill}>
        <Circle r={19} fill={on ? C.tint : C.white} />
        {CHAINS.flatMap(({ id, color }) => {
          if (!mix[id]) return [];
          const part = (LENGTH * mix[id]) / total;
          const arc = <Circle key={id} r={R} fill="none" stroke={color} strokeWidth={4.5} strokeDasharray={[part, LENGTH]} strokeDashoffset={-from} />;
          from += part;
          return [arc];
        })}
      </Svg>
      <Text allowFontScaling={false} style={s.number}>{total > 9999 ? `${Math.round(total / 1000)}k` : total}</Text>
    </View>
  );
}

const PinMarker = memo(({ pin, on, onPress }: { pin: Pin; on: boolean; onPress: (pin: Pin) => void }) => (
  <Marker id={pin.key} lngLat={[pin.lon, pin.lat]} anchor={pin.hotel ? "bottom" : "center"} onPress={() => onPress(pin)}>
    <View testID={pin.hotel ? "pin" : "pins"} accessible accessibilityRole="button" accessibilityLabel={pin.hotel ? pin.hotel.name : `${count(pin.count)} here`} collapsable={false}>
      {pin.hotel ? <Drop color={chainColor(pin.hotel.chain)} big={on} /> : <Ring mix={pin.mix!} total={pin.count} on={on} />}
    </View>
  </Marker>
));

interface Props {
  hotels: Hotel[];
  /** What the map should show when nothing is open: the place's hotels, whatever the filters. */
  whole: Point[];
  /** Goes up to bring the map back to that, after someone moved it. */
  turn?: number;
  /** Where the phone is, when it was asked. */
  me?: Point | undefined;
  picked: Hotel | undefined;
  /** How much of the map is covered from above and below. */
  top: number;
  bottom: number;
  onHotel: (hotel: Hotel) => void;
  onGroup: (hotels: Hotel[]) => void;
}

export function HotelMap({ hotels, whole, turn = 0, me, picked, top, bottom, onHotel, onGroup }: Props) {
  const style = useMapStyle();
  const camera = useRef<CameraRef>(null);
  const map = useRef<MapRef>(null);
  const zoom = useRef(4);
  const [view, setView] = useState<{ box: Box; level: number }>();
  const pins = useMemo(() => new Pins(hotels), [hotels]);
  const shown = useMemo(() => (view ? pins.in(view.box, view.level) : []), [pins, view]);
  const padding = { top: top + 40, bottom: bottom + 28, left: 34, right: 34 };
  const { width } = useWindowDimensions();
  const home = useMemo(() => viewOf(whole, width - padding.left - padding.right), [whole, width]);
  const initial = useRef(home && { bounds: home, padding });

  const look = useCallback((event: NativeSyntheticEvent<ViewStateChangeEvent>, moving: boolean) => {
    const { bounds, zoom: now } = event.nativeEvent;
    zoom.current = now;
    const level = levelOf(now);
    setView((before) => (moving && before?.level === level ? before : { box: bounds as Box, level }));
  }, []);

  // Another place, such as one picked from the search. An open hotel keeps the map where it is, until it closes.
  const spot = home?.join();
  const fitted = useRef({ spot, turn });
  useEffect(() => {
    if (!home || picked || (fitted.current.spot === spot && fitted.current.turn === turn)) return;
    fitted.current = { spot, turn };
    camera.current?.fitBounds(home, { padding, duration: 0 });
  }, [spot, turn, !picked]);

  useEffect(() => {
    if (!picked) return;
    camera.current?.easeTo({ center: [picked.lon, picked.lat], zoom: Math.min(MAX_ZOOM, pins.alone(picked, zoom.current)), padding, duration: glide() });
    // Only when another hotel is opened, not when the list is dragged.
  }, [picked]);

  const press = useCallback((pin: Pin) => {
    if (pin.hotel) return onHotel(pin.hotel);
    const opened = pins.open(pin);
    if ("list" in opened) return onGroup(opened.list);
    const [west, south, east, north] = opened.box;
    camera.current?.easeTo({ center: [(west + east) / 2, (south + north) / 2], zoom: Math.min(MAX_ZOOM, opened.zoom + 0.3), padding, duration: glide() });
  }, [pins, onHotel, onGroup, top, bottom]);

  return (
    <GlMap ref={map} style={StyleSheet.absoluteFill} mapStyle={style} touchRotate={false} touchPitch={false} compass={false} logo={false} attribution={false}
      onRegionIsChanging={(event) => look(event, true)} onRegionDidChange={(event) => look(event, false)}
      onDidFinishLoadingMap={() => { map.current?.getViewState().then(({ bounds, zoom: now }) => { zoom.current = now; setView({ box: bounds as Box, level: levelOf(now) }); }, console.warn); }}>
      <Camera ref={camera} maxZoom={MAX_ZOOM} initialViewState={initial.current ?? undefined} />
      {me && <Marker id="me" lngLat={[me.lon, me.lat]} anchor="center"><View testID="me" accessible accessibilityLabel="You are here" collapsable={false} style={s.halo}><View style={s.me} /></View></Marker>}
      {shown.map((pin) => <PinMarker key={pin.key} pin={pin} on={!!picked && !!view && pins.holds(pin, picked, view.level)} onPress={press} />)}
    </GlMap>
  );
}

const s = StyleSheet.create({
  number: { fontFamily: FONT.bold, fontSize: 14, color: C.ink },
  halo: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(31,122,224,0.18)" },
  me: { width: 18, height: 18, borderRadius: 9, borderWidth: 3, borderColor: C.white, backgroundColor: "#1f7ae0" },
});
