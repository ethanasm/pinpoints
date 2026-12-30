import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { AppState } from "react-native";
// Here so that the flights and trains are kept fresh before their tabs are ever opened.
import "../src/flights/store.ts";
import { refresh } from "../src/source.ts";
import "../src/trains/store.ts";
import { hotelSource, useStore } from "../src/store.ts";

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
