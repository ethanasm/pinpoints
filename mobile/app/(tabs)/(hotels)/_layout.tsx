import { Stack } from "expo-router";
import { C } from "../../../src/theme.ts";

/** What is under a place that was opened from another tab. */
export const unstable_settings = { initialRouteName: "hotels" };

export default function Hotels() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.panel } }}>
      <Stack.Screen name="hotels" />
      <Stack.Screen name="find" options={{ animation: "fade" }} />
      <Stack.Screen name="about" />
      {/* The map needs its left edge for itself, but not all of it. */}
      <Stack.Screen name="place/[id]" options={{ fullScreenGestureEnabled: false }} />
    </Stack>
  );
}
