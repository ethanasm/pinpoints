import { Stack } from "expo-router";
import { C } from "../../../src/theme.ts";

export const unstable_settings = { initialRouteName: "index" };

/** The app opens here. */
export default function Explore() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.panel } }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="explore/find" options={{ animation: "fade" }} />
      <Stack.Screen name="explore/about" />
      {/* The map needs its left edge for itself, but not all of it. */}
      <Stack.Screen name="explore/show" options={{ fullScreenGestureEnabled: false }} />
      <Stack.Screen name="explore/hotels" options={{ fullScreenGestureEnabled: false }} />
    </Stack>
  );
}
