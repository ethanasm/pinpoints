import type { ExpoConfig } from "expo/config";
import { withEntitlementsPlist, type ConfigPlugin } from "expo/config-plugins";
import { version } from "./package.json";

/**
 * Asking people to subscribe, off unless PINPOINTS_PAID is set:
 *  - "1" sells through the App Store. It needs REVENUECAT_IOS_PUBLIC_KEY, which every copy of the app
 *    contains, and takes PINPOINTS_SITE to use the test server.
 *  - "demo" is a pretend store for ios.yml, and never goes to TestFlight.
 * testflight.yml sets "1" only in a run started by hand that asks for it, and checks that the signed app kept the two
 * entitlements below.
 */
function paying() {
  const mode = process.env.PINPOINTS_PAID;
  if (!mode) return null;
  const site = process.env.PINPOINTS_SITE ?? "https://pinpoints.ethanasm.me";
  if (!/^https:\/\/[a-z0-9.-]+$/.test(site)) throw new Error("PINPOINTS_SITE has to be an https address with nothing after the name");
  if (mode === "demo") {
    if (process.env.BUILD_NUMBER) throw new Error("The demo store can't go to TestFlight");
    return { mode, key: "", site };
  }
  if (mode !== "1") throw new Error("PINPOINTS_PAID has to be 1 or demo");
  const key = process.env.REVENUECAT_IOS_PUBLIC_KEY ?? "";
  if (!/^appl_\w+$/.test(key)) throw new Error("REVENUECAT_IOS_PUBLIC_KEY is missing, or isn't the public key for the iPhone app");
  return { mode: "live", key, site };
}
const pay = paying();
/** "Track prices in Vacation Price Tracker" on a flight (src/track.tsx). Off until the maintainer says so, and ios.yml looks at it in the demo. */
const track = process.env.PINPOINTS_TRACK === "1";

/**
 * The icon and the launch picture of the new look, which PINPOINTS_NEXT=1 builds (metro.config.js does the same for the code).
 * testflight.yml and ios.yml set it. They are in the native app, so putting new code in one doesn't change them.
 */
const NEXT = process.env.PINPOINTS_NEXT === "1";

/** expo-apple-authentication asks for this just by being installed. */
const withoutAppleSignIn: ConfigPlugin = (config) => withEntitlementsPlist(config, (made) => {
  delete made.modResults["com.apple.developer.applesignin"];
  return made;
});

const config: ExpoConfig = {
  name: "Pinpoints",
  slug: "pinpoints",
  // The version people see. testflight.yml counts up from the last one it sent. To set one by hand, such as
  // 1.0.0, raise it in package.json.
  version: process.env.APP_VERSION || version,
  platforms: ["ios"],
  orientation: "portrait",
  scheme: "pinpoints",
  icon: NEXT ? "./assets/icon.next.png" : "./assets/icon.png",
  userInterfaceStyle: "automatic",
  ios: {
    bundleIdentifier: "me.ethanasm.pinpoints",
    // testflight.yml sets the real one.
    buildNumber: process.env.BUILD_NUMBER ?? "1",
    supportsTablet: false,
    // For a phone in dark mode, and one whose icons all have one color.
    ...(NEXT && { icon: { light: "./assets/icon.next.png", dark: "./assets/icon-dark.next.png", tinted: "./assets/icon-tinted.next.png" } }),
    // Only standard HTTPS, so App Store Connect needn't ask about encryption for each build.
    config: { usesNonExemptEncryption: false },
    // Google's sign-in ends on a page of the site, which iOS hands only to the app that the site names.
    ...(pay && { usesAppleSignIn: true, associatedDomains: [`webcredentials:${new URL(pay.site).host}`] }),
  },
  plugins: [
    "expo-router",
    "@maplibre/maplibre-react-native",
    // Only while the app is open, and only after a tap on "Hotels near me".
    ["expo-location", {
      locationWhenInUsePermission: "To find the hotels closest to you. Pinpoints works this out on your phone and never receives where you are.",
      locationAlwaysAndWhenInUsePermission: false,
      locationAlwaysPermission: false,
      locationFullAccuracyPermission: false,
      motionUsagePermission: false,
    }],
    ["expo-splash-screen", { image: NEXT ? "./assets/splash.next.png" : "./assets/splash.png", imageWidth: 96, backgroundColor: NEXT ? "#061e24" : "#0b3f45" }],
    ["expo-font", {
      fonts: [
        "node_modules/@expo-google-fonts/figtree/500Medium/Figtree_500Medium.ttf",
        "node_modules/@expo-google-fonts/figtree/600SemiBold/Figtree_600SemiBold.ttf",
        "node_modules/@expo-google-fonts/gabarito/600SemiBold/Gabarito_600SemiBold.ttf",
      ],
    }],
  ],
  ...((pay || track) && { extra: { ...(pay && { pay }), ...(track && { track }) } }),
  experiments: { typedRoutes: true },
};

export default pay ? config : withoutAppleSignIn(config);
