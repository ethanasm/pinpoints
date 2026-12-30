// A pretend App Store, sign-in and server, so that CI can go through every screen in the simulator.
// app.config.ts refuses to build this for TestFlight. The prices are made up.
import type { Subscription } from "../../../web/src/account/words.ts";
import type { AppleAnswer, Identity } from "./pass.ts";
import type { Keep, Login, Shop } from "./pay.ts";
import type { Server } from "./server.ts";

const DAYS = 86_400;
const now = () => Date.now() / 1000;
const pause = () => new Promise((done) => setTimeout(done, 400));
const bought = (plan: "monthly" | "yearly"): Subscription => ({ store: "app_store", plan, trial: true, expiresAt: now() + 14 * DAYS, graceUntil: null, willRenew: true, paymentProblem: false });

export function demo(): { shop: Shop; server: Server; login: Login; keep: Keep } {
  let mine: Subscription[] = [];
  /** After signing out, restoring finds a subscription whose payment failed. It is paid by the next time that is checked. */
  let failed = false;
  let user: string | null = null;
  let token: string | null = null;
  let identities: Identity[] = [];
  const answer = async (): Promise<AppleAnswer> => { await pause(); return { at: now(), subscriptions: mine }; };
  return {
    shop: {
      start() {},
      offers: async () => { await pause(); return [{ plan: "monthly", price: "$1.11", trialDays: 14 }, { plan: "yearly", price: "$11.11", trialDays: 14 }]; },
      buy(plan) { mine = [bought(plan)]; return answer(); },
      restore() {
        if (failed) mine = [{ ...bought("yearly"), trial: false, expiresAt: now() - 60, paymentProblem: true }];
        return answer();
      },
      purchases: answer,
      fresh() {
        if (mine.some((s) => s.paymentProblem)) mine = [{ ...bought("yearly"), trial: false }];
        return answer();
      },
      move: answer,
      account: async () => user,
      signIn(account) { user = account; return answer(); },
      signOut() { user = null; mine = []; failed = true; return answer(); },
    },
    server: {
      trade: async (provider) => { identities = [{ provider, email: "someone@example.com" }]; return "demo"; },
      account: async () => ({ at: now(), id: "demo", identities, access: mine.length > 0, free: false, subscriptions: mine }),
      recheck: async () => {}, signOut: async () => {}, remove: async () => {},
    },
    login: async () => { await pause(); return { code: "demo", verifier: "demo" }; },
    keep: { token: async () => token, setToken: async (to) => { token = to; }, memory: () => null, setMemory() {} },
  };
}
