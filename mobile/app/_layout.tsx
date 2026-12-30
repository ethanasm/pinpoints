import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { AppState } from "react-native";
// Each looks for newer data in the order they are here, so the hotels come first. The flights and
// trains are here so that they are kept fresh before their tabs are ever opened.
import { hotelSource, useStore } from "../src/store.ts";
import "../src/flights/store.ts";
import "../src/trains/store.ts";
import { refresh } from "../src/source.ts";

void SplashScreen.preventAutoHideAsync();

export default function Root() {
  const { data } = useStore();
  useEffect(() => {
    void hotelSource.load().then(refresh);
    const watch = AppState.addEventListener("change", (state) => { if (state === "active") void refresh(); });
    return () => watch.remove();
  }, []);
  useEffect(() => { if (data !== "loading") SplashScreen.hide(); }, [data]);
  return <><StatusBar style="dark" /><Stack screenOptions={{ headerShown: false }} /></>;
}
