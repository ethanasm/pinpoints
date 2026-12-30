// Whether this build asks people to pay, from app.config.ts. While it is off, nothing here runs and
// the app opens as it always has.
import Constants from "expo-constants";

export interface PayConfig {
  /** "demo" is for the simulator in CI: a pretend App Store and server, so that every screen can be looked at. */
  mode: "live" | "demo";
  /** RevenueCat's public key for the app. Every copy of the app contains it. */
  key: string;
  site: string;
}

export const PAY = (Constants.expoConfig?.extra?.["pay"] as PayConfig | undefined) ?? null;

/** Whether the app is sold in the EU and UK, which want a few things said. The launch is without them. */
export const EUROPE: boolean = false;
