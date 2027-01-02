import { Stack } from "expo-router";
import { C } from "../../../src/theme.ts";

export const unstable_settings = { initialRouteName: "index" };

export default function SavedTab() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.panel } }}>
      <Stack.Screen name="index" />
      {/* The map needs its left edge for itself, but not all of it. */}
      <Stack.Screen name="hotels" options={{ fullScreenGestureEnabled: false }} />
      <Stack.Screen name="near" options={{ fullScreenGestureEnabled: false }} />
    </Stack>
  );
}
