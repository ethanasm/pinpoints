import { NativeTabs } from "expo-router/native-tabs";
import { C, FONT } from "../../src/theme.ts";

/** Where the tabs start again after the pay screen stood in their place. Without this Expo Router takes the shortest name in brackets, so Hotels. */
export const unstable_settings = { initialRouteName: "(explore)" };

export default function Tabs() {
  return (
    // These screens leave room for the bars themselves.
    <NativeTabs tintColor={C.deep} minimizeBehavior="never" labelStyle={{ fontFamily: FONT.bold, fontSize: 11 }}>
      <NativeTabs.Trigger name="(explore)" disableAutomaticContentInsets><NativeTabs.Trigger.Icon sf={{ default: "globe.americas", selected: "globe.americas.fill" }} /><NativeTabs.Trigger.Label>Explore</NativeTabs.Trigger.Label></NativeTabs.Trigger>
      <NativeTabs.Trigger name="(hotels)" disableAutomaticContentInsets><NativeTabs.Trigger.Icon sf={{ default: "bed.double", selected: "bed.double.fill" }} /><NativeTabs.Trigger.Label>Hotels</NativeTabs.Trigger.Label></NativeTabs.Trigger>
      <NativeTabs.Trigger name="flights" disableAutomaticContentInsets><NativeTabs.Trigger.Icon sf="airplane" /><NativeTabs.Trigger.Label>Flights</NativeTabs.Trigger.Label></NativeTabs.Trigger>
      <NativeTabs.Trigger name="trains" disableAutomaticContentInsets><NativeTabs.Trigger.Icon sf={{ default: "tram", selected: "tram.fill" }} /><NativeTabs.Trigger.Label>Trains</NativeTabs.Trigger.Label></NativeTabs.Trigger>
      <NativeTabs.Trigger name="saved" disableAutomaticContentInsets><NativeTabs.Trigger.Icon sf={{ default: "heart", selected: "heart.fill" }} /><NativeTabs.Trigger.Label>Saved</NativeTabs.Trigger.Label></NativeTabs.Trigger>
    </NativeTabs>
  );
}
