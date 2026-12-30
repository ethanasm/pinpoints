// Where the phone is. Asked for only once someone taps "Hotels near me", and only while that is open.
import { Accuracy, getCurrentPositionAsync, getLastKnownPositionAsync, hasServicesEnabledAsync, requestForegroundPermissionsAsync, type LocationObject } from "expo-location";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import type { Point } from "../../shared/geo.ts";

export type Where =
  | { state: "looking" | "refused" | "off" | "failed" }
  /** `rough` when the phone only gives the part of town, which people can choose. */
  | { state: "here"; at: Point; rough: boolean };

const MINUTE = 60_000;
/** Someone who comes back to the app after this long may have moved. */
const STALE = 10 * MINUTE;
const PATIENCE = 20_000;
/** Meters. Above this it is a part of town, not a place. */
const ROUGH = 1500;

const here = ({ coords }: LocationObject): Where => ({ state: "here", at: { lat: coords.latitude, lon: coords.longitude }, rough: (coords.accuracy ?? 0) > ROUGH });

const inTime = <T>(promise: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([promise, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("No position in time")), PATIENCE); })]).finally(() => clearTimeout(timer));
};

async function look(again: boolean): Promise<Where> {
  try {
    if (!(await hasServicesEnabledAsync())) return { state: "off" };
    if (!(await requestForegroundPermissionsAsync()).granted) return { state: "refused" };
    const last = again ? null : await getLastKnownPositionAsync({ maxAge: 2 * MINUTE, requiredAccuracy: 200 });
    if (last) return here(last);
    try {
      return here(await inTime(getCurrentPositionAsync({ accuracy: Accuracy.Balanced })));
    } catch (error) {
      console.warn(error);
      // Indoors or on a plane, where it was a while ago is better than nothing.
      const before = await getLastKnownPositionAsync({ maxAge: 60 * MINUTE });
      return before ? here(before) : { state: "failed" };
    }
  } catch (error) {
    console.warn(error);
    return { state: "failed" };
  }
}

export function useWhere(): { where: Where; again: () => void } {
  const [where, setWhere] = useState<Where>({ state: "looking" });
  const now = useRef({ where, since: 0, busy: false, gone: false });
  const find = useCallback(async (again: boolean) => {
    const { current } = now;
    if (current.busy) return;
    current.busy = true;
    const found = await look(again);
    current.busy = false;
    if (current.gone) return;
    // A position that can't be renewed is still about right.
    if (found.state === "failed" && current.where.state === "here") return;
    current.where = found;
    current.since = Date.now();
    setWhere(found);
  }, []);
  useEffect(() => {
    now.current.gone = false;
    void find(false);
    const watch = AppState.addEventListener("change", (state) => {
      const { where: was, since } = now.current;
      // Back from Settings, or after a while.
      if (state === "active" && since && (was.state !== "here" || Date.now() - since > STALE)) void find(false);
    });
    return () => { now.current.gone = true; watch.remove(); };
  }, []);
  const again = useCallback(() => {
    if (now.current.where.state !== "here") setWhere({ state: "looking" });
    void find(true);
  }, []);
  return { where, again };
}
