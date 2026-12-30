// Where the phone is. Asked for only once someone taps "Hotels near me", and only while that is on the screen.
import { useFocusEffect, useNavigation } from "expo-router";
import { Accuracy, getCurrentPositionAsync, getForegroundPermissionsAsync, getLastKnownPositionAsync, hasServicesEnabledAsync, requestForegroundPermissionsAsync, type LocationObject, type LocationPermissionResponse } from "expo-location";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, AppState } from "react-native";
import { keep, look, renews, type Fix, type Phone, type Where } from "./position.ts";

type How = Parameters<typeof look>[1];
const PATIENCE = 20_000;

const fix = ({ coords, timestamp }: LocationObject): Fix => ({ lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy, at: timestamp });
const answer = ({ granted, canAskAgain }: LocationPermissionResponse) => ({ yes: granted, ask: canAskAgain });

const inTime = <T>(promise: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([promise, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("No position in time")), PATIENCE); })]).finally(() => clearTimeout(timer));
};

const phone: Phone = {
  on: hasServicesEnabledAsync,
  allowed: async () => answer(await getForegroundPermissionsAsync()),
  request: async () => answer(await requestForegroundPermissionsAsync()),
  last: async (maxAge, requiredAccuracy) => {
    const last = await getLastKnownPositionAsync({ maxAge, ...(requiredAccuracy && { requiredAccuracy }) });
    return last && fix(last);
  },
  current: async () => fix(await inTime(getCurrentPositionAsync({ accuracy: Accuracy.Balanced }))),
  now: Date.now,
};

/** `busy` while it looks again after a tap, with the last position still showing. */
export function useWhere(): { where: Where; busy: boolean; again: () => void } {
  const navigation = useNavigation();
  const [where, setWhere] = useState<Where>({ state: "looking" });
  const [busy, setBusy] = useState(false);
  const now = useRef({ where, since: 0, running: "" as "" | How, asked: false, gone: false });
  const find = useCallback(async (how: How) => {
    const { current } = now;
    if (current.running && current.running !== "renew") return;
    if (how === "again") {
      setBusy(true);
      AccessibilityInfo.announceForAccessibility("Finding where you are");
    }
    if (current.running) {
      // A tap while it looks by itself gets its turn after that.
      current.asked ||= how === "again";
      return;
    }
    current.running = how;
    const found = keep(current.where, await look(phone, how));
    current.running = "";
    if (current.gone) return;
    current.where = found;
    current.since = Date.now();
    setWhere(found);
    if (current.asked) {
      current.asked = false;
      void find("again");
      return;
    }
    setBusy(false);
    if (how === "again") AccessibilityInfo.announceForAccessibility(found.state === "here" && !found.old ? "Found where you are" : "We couldn't find where you are now");
  }, []);
  useEffect(() => {
    now.current.gone = false;
    void find("first");
    return () => { now.current.gone = true; };
  }, []);
  const renew = useCallback(() => { if (renews(now.current.where, now.current.since, Date.now())) void find("renew"); }, []);
  // Back from another tab or the search, or back in the app. Not while another screen is in front.
  useFocusEffect(renew);
  useEffect(() => {
    const watch = AppState.addEventListener("change", (state) => { if (state === "active" && navigation.isFocused()) renew(); });
    return () => watch.remove();
  }, [navigation]);
  const again = useCallback(() => {
    if (now.current.where.state !== "here") setWhere({ state: "looking" });
    void find("again");
  }, []);
  return { where, busy, again };
}
