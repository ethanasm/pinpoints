import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "Pinpoints",
  slug: "pinpoints",
  // The version people see. Raise it by hand once a version is out.
  version: "0.1.0",
  platforms: ["ios"],
  orientation: "portrait",
  scheme: "pinpoints",
  icon: "./assets/icon.png",
  // Dark mode comes in a later step.
  userInterfaceStyle: "light",
  ios: {
    bundleIdentifier: "me.ethanasm.pinpoints",
    // testflight.yml sets the real one.
    buildNumber: process.env.BUILD_NUMBER ?? "1",
    supportsTablet: false,
    // Only standard HTTPS, so App Store Connect needn't ask about encryption for each build.
    config: { usesNonExemptEncryption: false },
  },
  plugins: [
    "expo-router",
    "@maplibre/maplibre-react-native",
    ["expo-splash-screen", { image: "./assets/splash.png", imageWidth: 96, backgroundColor: "#ffffff" }],
    ["expo-font", {
      fonts: [
        "node_modules/@expo-google-fonts/figtree/400Regular/Figtree_400Regular.ttf",
        "node_modules/@expo-google-fonts/figtree/600SemiBold/Figtree_600SemiBold.ttf",
        "node_modules/@expo-google-fonts/gabarito/600SemiBold/Gabarito_600SemiBold.ttf",
      ],
    }],
  ],
  experiments: { typedRoutes: true },
};

export default config;
