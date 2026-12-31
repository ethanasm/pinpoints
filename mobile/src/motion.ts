// Whether the phone is set to "Reduce Motion". Things then go to their place at once.
import { AccessibilityInfo } from "react-native";

let reduced = false;
const set = (on: boolean) => { reduced = on; };
AccessibilityInfo.isReduceMotionEnabled().then(set, console.warn);
AccessibilityInfo.addEventListener("reduceMotionChanged", set);

export const still = () => reduced;
/** How long the map takes to move, in milliseconds. */
export const glide = () => (reduced ? 0 : 500);
