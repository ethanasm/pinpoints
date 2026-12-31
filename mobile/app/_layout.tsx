import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { setStatusBarStyle, StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { AppState } from "react-native";
// Each looks for newer data in the order they are here, so the hotels come first. The flights and
// trains are here so that they are kept fresh before their tabs are ever opened.
import { Programs } from "../src/programs.tsx";
import { hotelSource, useMine, useStore } from "../src/store.ts";
import "../src/flights/store.ts";
import "../src/trains/store.ts";
import { Paywall, Thanks, Welcome } from "../src/pay/paywall.tsx";
import { pay, useAccess } from "../src/pay/store.ts";
import { refresh } from "../src/source.ts";
import { useDarkInFront } from "../src/ui.tsx";

void SplashScreen.preventAutoHideAsync();

export default function Root() {
  const { data } = useStore();
  const { status, thanks } = useAccess();
  const asked = useMine() !== null;
  useEffect(() => {
    void hotelSource.load().then(refresh);
    void pay?.start();
    const watch = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      void refresh();
      void pay?.refresh();
    });
    return () => watch.remove();
  }, []);
  // The pay screen has no stack, and iOS would keep the light clock of a dark screen that was open before it.
  useEffect(() => { setStatusBarStyle("auto"); }, [status]);
  const bar = useDarkInFront() ? "light" : "auto";
  const ready = data !== "loading" && status !== "starting";
  useEffect(() => { if (ready) SplashScreen.hide(); }, [ready]);
  if (status === "starting") return null;
  return <><StatusBar style="auto" />{status === "shut" ? <Paywall /> : thanks === "offer" ? <Welcome /> : !asked ? <Programs first /> : <Stack screenOptions={{ headerShown: false }}><Stack.Screen name="(tabs)" options={{ statusBarStyle: bar }} /><Stack.Screen name="account" options={{ presentation: "fullScreenModal" }} /><Stack.Screen name="programs" options={{ presentation: "fullScreenModal" }} /><Stack.Screen name="licenses" options={{ presentation: "fullScreenModal" }} /></Stack>}{status === "open" && thanks === "done" && <Thanks />}</>;
}
