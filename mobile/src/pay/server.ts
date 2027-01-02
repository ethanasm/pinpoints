// Our server, as the app talks to it: sign-in, the account and nothing about buying.
import type { Provider, Subscription } from "../../../web/src/account/words.ts";
import { type AccountAnswer, endOf, type Identity } from "./pass.ts";

export interface Server {
  /** Trades a sign-in's code for a session. Null when it took too long, false when this person isn't invited. */
  trade(provider: Provider, code: string, verifier: string): Promise<string | null | false>;
  /** Null when the session is over. */
  account(token: string): Promise<AccountAnswer | null>;
  /** Has it look at the purchases again. "pending": a payment on the website is on its way. "later": it was asked a moment ago, and only says after LATER_MS. "unknown": it said nothing about that. Null: there is none. */
  recheck(token: string): Promise<"pending" | "later" | "unknown" | null>;
  signOut(token: string): Promise<void>;
  remove(token: string): Promise<void>;
}

const TIMEOUT = 20_000;
/** Says that this version ends included access on time. Older ones don't, so the server never gives it to them (worker/src/accounts/http.ts). */
const READS = { "x-pinpoints-reads": "bundled-until" };
/** The account screen shows what is included beside an own subscription too. */
const ALL = { "x-pinpoints-ask": "all" };
/** The server asks the stores for one person once in 5 seconds (worker/src/billing/routes.ts). */
export const LATER_MS = 5500;
/** What the server says to someone who may not sign in before the launch (worker/src/accounts/routes.ts). */
const NOT_INVITED = "not on the test list";

export function makeServer(site: string, fetcher: typeof fetch, clock: () => number): Server {
  /** Statuses that are an answer. 403 is only one to someone signing in. */
  const answers = (status: number, path: string) => status === 401 || (status === 403 && path.startsWith("/api/auth/app/"));
  /** Answers with the status and what was sent back, or throws when the server isn't there or fails. */
  const ask = async (path: string, method: string, token: string | null, body?: object): Promise<{ status: number; data: Record<string, unknown> }> => {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), TIMEOUT);
    try {
      const res = await fetcher(site + path, {
        method, cache: "no-store", credentials: "omit", signal: stop.signal,
        headers: { ...(token && { authorization: `Bearer ${token}`, ...READS, ...ALL }), ...(body && { "content-type": "application/json" }) },
        ...(body && { body: JSON.stringify(body) }),
      });
      if (!res.ok && !answers(res.status, path)) throw new Error(`${path}: HTTP ${res.status}`);
      return { status: res.status, data: (await res.json()) as Record<string, unknown> };
    } finally {
      clearTimeout(timer);
    }
  };
  return {
    async trade(provider, code, verifier) {
      const { status, data } = await ask(`/api/auth/app/${provider}`, "POST", null, { code, verifier });
      if (status === 401) return null;
      if (data["error"] === NOT_INVITED) return false;
      if (status !== 200) throw new Error(`Signing in: HTTP ${status}`);
      if (typeof data["token"] !== "string") throw new Error("No session in the answer");
      return data["token"];
    },
    async account(token) {
      const { status, data } = await ask("/api/account", "GET", token);
      if (status === 401 || data["signedIn"] === false) return null;
      // Anything else would open or close the app by accident.
      if (typeof data["id"] !== "string" || typeof data["access"] !== "boolean" || !Array.isArray(data["subscriptions"])) throw new Error("Not an account");
      return {
        at: clock(), id: data["id"], access: data["access"], free: data["free"] === true,
        ...(data["bundledUntil"] !== undefined && data["bundledUntil"] !== null && { bundledUntil: endOf(data["bundledUntil"]) }),
        subscriptions: data["subscriptions"] as Subscription[], identities: (data["identities"] ?? []) as Identity[],
      };
    },
    async recheck(token) {
      const { data } = await ask("/api/billing/refresh", "POST", token);
      return data["pending"] === true ? "pending" : data["later"] === true ? "later" : data["access"] === true || data["pending"] === false ? null : "unknown";
    },
    async signOut(token) { await ask("/api/auth/sign-out", "POST", token); },
    async remove(token) {
      const { data } = await ask("/api/account", "DELETE", token);
      if (data["deleted"] !== true) throw new Error("The account is still there");
    },
  };
}
