// What sign-in needs from the Worker's settings. Everything is optional: until the paid app
// launches none of it is set, and every account route answers as if it did not exist.
import type { Database } from "./d1.ts";

/** The iPhone app, which is also its own client for Sign in with Apple. */
export const BUNDLE_ID = "me.ethanasm.pinpoints";

export interface AccountsEnv {
  /** "off" (the default), "test" or "live". Nothing about accounts or payment runs while it is off. */
  BILLING_MODE?: string;
  /**
   * Who may sign in until Pinpoints opens: email addresses with commas between them. Nobody can while it
   * is empty. In "test" it can be * too, for anyone on a developer's own machine. Keep it after the opening: the
   * count of sign-ins goes on leaving these people out.
   */
  TEST_PEOPLE?: string;
  /** "on" lets everyone sign in where BILLING_MODE is "live". Only the maintainer decides that. */
  OPEN_TO_EVERYONE?: string;
  /**
   * "on" lets everyone sign in from the iPhone app where BILLING_MODE is "live", so that Apple's reviewers can,
   * while the website stays closed. Only the maintainer decides that. It gives nobody access without paying.
   */
  OPEN_TO_APP?: string;
  /**
   * "on" shows the map to everyone, signed in or not, and makes what people pay for Pro (shared/pro.ts). That opens
   * Pinpoints to the public, so only the maintainer decides it. It doesn't change who may sign in, or who has access.
   */
  FREE_MAP?: string;
  /**
   * Who never has to pay: email addresses with commas between them, a secret like the list above. It goes on
   * counting once Pinpoints is open, and doesn't let anyone sign in by itself.
   */
  FREE_PEOPLE?: string;
  ACCOUNTS?: Database;
  /** Encrypts Apple's tokens and the account a sign-in is being added to. At least 32 characters. */
  ACCOUNTS_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  APPLE_TEAM_ID?: string;
  APPLE_KEY_ID?: string;
  /** The .p8 file, with real or escaped line breaks. */
  APPLE_PRIVATE_KEY?: string;
  APPLE_WEB_CLIENT_ID?: string;
}

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
}

export interface AppleConfig {
  teamId: string;
  keyId: string;
  privateKey: string;
  webClientId: string;
}

export interface AccountsConfig {
  mode: "test" | "live";
  db: Database;
  secret: string;
  google: GoogleConfig | null;
  apple: AppleConfig | null;
  /** Whether someone with this verified address may sign in, on the website or in the iPhone app. */
  welcomes: (email: string | null, app: boolean) => boolean;
  /** Whether the front page may invite everyone. A test server shows it the way it will be. */
  open: boolean;
  /** Whether someone with this verified address never has to pay. */
  paysNothing: (email: string) => boolean;
  /** Whether this verified address, the one that `welcomes` was asked about, was invited. In live that means before the opening, so it's the maintainer or a tester. */
  invited: (email: string) => boolean;
}

const addresses = (list = "") => new Set(list.toLowerCase().split(",").map((p) => p.trim()).filter(Boolean));

/** Null while accounts are switched off. Throws when they are switched on but not set up. */
export function accountsConfig(env: AccountsEnv): AccountsConfig | null {
  const mode = env.BILLING_MODE || "off";
  if (mode === "off") return null;
  if (mode !== "test" && mode !== "live") throw new Error("BILLING_MODE must be off, test or live");
  if (!env.ACCOUNTS) throw new Error("ACCOUNTS is not bound");
  if (!env.ACCOUNTS_SECRET || env.ACCOUNTS_SECRET.length < 32) throw new Error("ACCOUNTS_SECRET is missing or too short");
  const google = env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
    ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET }
    : null;
  const apple = env.APPLE_TEAM_ID && env.APPLE_KEY_ID && env.APPLE_PRIVATE_KEY && env.APPLE_WEB_CLIENT_ID
    ? { teamId: env.APPLE_TEAM_ID, keyId: env.APPLE_KEY_ID, privateKey: env.APPLE_PRIVATE_KEY, webClientId: env.APPLE_WEB_CLIENT_ID }
    : null;
  const people = addresses(env.TEST_PEOPLE);
  const everyone = mode === "live" ? env.OPEN_TO_EVERYONE === "on" : people.has("*");
  const everyApp = everyone || (mode === "live" && env.OPEN_TO_APP === "on");
  const welcomes = (email: string | null, app: boolean) => (app ? everyApp : everyone) || (email !== null && people.has(email));
  const free = addresses(env.FREE_PEOPLE);
  return { mode, db: env.ACCOUNTS, secret: env.ACCOUNTS_SECRET, google, apple, welcomes, open: everyone || mode === "test", paysNothing: (email) => free.has(email), invited: (email) => people.has(email) };
}
