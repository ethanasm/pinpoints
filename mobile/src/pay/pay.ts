// Paying, signing in and what each changes. Everything outside is handed in, so the tests can run all of it.
import { type Plan, type Provider, SIGN_IN_RESULT } from "../../../web/src/account/words.ts";
import { accountOpen, type AppleAnswer, appleOpen, bundledUntil, delivered, isOpen, type Memory, NOTHING, readMemory, retrying, shutsAt, unpaid } from "./pass.ts";
import { LATER_MS, type Server } from "./server.ts";
import { NOT_OPEN, type Offer } from "./words.ts";

/** The App Store, through RevenueCat. */
export interface Shop {
  /** `account` is who was signed in last, or null. `changed` hears of purchases made outside the app. */
  start(account: string | null, changed: (answer: AppleAnswer) => void): void;
  offers(): Promise<Offer[]>;
  buy(plan: Plan): Promise<AppleAnswer | "cancelled" | "pending">;
  /** Asks the App Store, which may ask for a password. */
  restore(): Promise<AppleAnswer>;
  /** Moves what this phone bought to whoever is signed in, without asking for anything. */
  move(): Promise<AppleAnswer>;
  /** Can be an answer from a few minutes ago. */
  purchases(): Promise<AppleAnswer>;
  /** Asked now, for when a payment may just have been fixed. */
  fresh(): Promise<AppleAnswer>;
  /** The account that purchases are recorded under, or null for none. */
  account(): Promise<string | null>;
  signIn(account: string): Promise<AppleAnswer>;
  signOut(): Promise<AppleAnswer>;
}

/** Google's or Apple's own sign-in. */
export type Login = (provider: Provider) => Promise<{ code: string; verifier: string } | "cancelled" | "expired" | "failed" | "not-open">;

export interface Keep {
  token(): Promise<string | null>;
  setToken(token: string | null): Promise<void>;
  memory(): string | null;
  setMemory(text: string): void;
}

export type Doing = "buying" | "checking" | "restoring" | "signing in" | "signing out" | "deleting";

export interface PayState {
  /** "starting" until it is known whether to open. */
  status: "starting" | "open" | "shut";
  memory: Memory;
  offers: Offer[] | "loading" | "failed";
  /** Just subscribed on this phone. Someone without an account is offered one too. Never after a payment that was fixed, or a purchase made elsewhere. */
  thanks: "offer" | "done" | null;
  doing: Doing | null;
  /** What happened, for the person. Empty when there is nothing to say. */
  said: string;
}

export interface Pay {
  get(): PayState;
  subscribe(listener: () => void): () => void;
  start(): Promise<void>;
  /** Asks again, at most every few minutes. */
  refresh(): Promise<void>;
  /** Each time the pay screen appears: a trial that was used since must not be offered again. */
  loadOffers(): Promise<void>;
  buy(plan: Plan): Promise<void>;
  restore(): Promise<void>;
  /** Whether a payment that failed went through since, or a purchase was approved. */
  check(): Promise<void>;
  /** The purchase that was waiting wasn't approved, they say. Looks once more, then offers the plans again. */
  startOver(): Promise<void>;
  signIn(provider: Provider): Promise<void>;
  signOut(): Promise<void>;
  remove(): Promise<void>;
  /** "Not now". */
  later(): void;
  hush(): void;
}

/** How long opening waits for an answer before showing the pay screen. */
const PATIENCE = 10_000;
const AGAIN = 10 * 60;
const NOT_YET = "Your purchase hasn't been confirmed yet, so don't buy again. Pinpoints opens once it is.";
const SIGNED_OUT = "You've been signed out. Sign in again to use your account.";
const SIGN_IN_TO_FIX = "You've been signed out, and the last payment for your website subscription hadn't gone through. Sign in again to see whether it's paid.";

export function makePay({ shop, server, login, keep, now, wait }: { shop: Shop; server: Server; login: Login; keep: Keep; now: () => number; wait: (ms: number) => Promise<void> }): Pay {
  let state: PayState = { status: "starting", memory: NOTHING, offers: "loading", thanks: null, doing: null, said: "" };
  let started: Promise<void> | undefined;
  let refreshing: Promise<void> | undefined;
  let lastTry = -Infinity;
  /** Bought here and not thanked for yet. Apple may let it through only later. */
  let ordered = false;
  /** The end of access that is being waited for. */
  let ends: number | null = null;
  /** It ended while something else was being done. */
  let ended = false;
  const listeners = new Set<() => void>();

  const set = (change: Partial<PayState>) => {
    state = { ...state, ...change };
    for (const listener of listeners) listener();
  };
  const remember = (change: Partial<Memory>) => {
    const memory = { ...state.memory, ...change };
    keep.setMemory(JSON.stringify(memory));
    set({ memory });
  };
  /** Opens or shuts the app by what is known now. Opening leaves the pay screen, and what it said, behind. */
  const decide = () => {
    const status = isOpen(state.memory, now()) ? "open" : "shut";
    const thank = ordered && appleOpen(state.memory, now());
    if (thank) ordered = false;
    if (state.memory.ordered && delivered(state.memory, now())) remember({ ordered: undefined });
    set({ status, ...(status === "open" && state.status === "shut" && { said: "" }), ...(thank && { thanks: state.memory.account ? "done" : "offer" }) });
    // Access ends on time in an app that stays open too, whichever part of it lasts longest.
    const until = status === "open" ? shutsAt(state.memory, now()) : null;
    if (until === ends) return;
    ends = until;
    // Timers can't wait longer than 24 days. This looks again then.
    if (until !== null) void wait(Math.min(Math.ceil((until - now()) * 1000), 2 ** 31 - 1)).then(() => {
      if (ends !== until) return;
      ends = null;
      // Shuts it, and asks whether it was renewed since. Whatever is being done is left to finish before asking, but not before shutting.
      if (state.doing) { ended = true; decide(); return; }
      // A look that is under way may have its answer from before the end.
      const before = refreshing;
      void refresh();
      void before?.then(() => { if (state.status === "shut") void refresh(); });
    });
  };

  /** Signed out, with a website payment that failed and is still being tried. */
  const owed = () => !state.memory.account && unpaid(state.memory, now()).length > 0;

  /**
   * Makes RevenueCat record purchases under whoever is signed in. What this phone bought before that
   * goes along, unless the account already had such a purchase once: then it has to be moved.
   */
  async function settle(fresh = false, account: Memory["account"] = null): Promise<void> {
    const id = state.memory.customer ?? null;
    const current = await shop.account();
    let answer: AppleAnswer;
    if (id === current) {
      answer = await (fresh ? shop.fresh() : shop.purchases());
      // Restore on another phone can move a purchase while RevenueCat still has it cached here.
      // Ask the store before keeping or dropping it. The account may simply be behind.
      if (!fresh && account && appleOpen({ ...NOTHING, apple: answer }, now()) &&
          !account.subscriptions.some(s => s.store === "app_store" && s.expiresAt > now())) {
        answer = await shop.fresh();
      }
    } else if (id === null) answer = await shop.signOut();
    else {
      // Only from nobody. From another account it is theirs, until someone asks to restore it here.
      if (current === null && appleOpen(state.memory, now())) remember({ moving: true });
      answer = await shop.signIn(id);
    }
    if (id !== null && state.memory.moving) {
      if (!appleOpen({ ...NOTHING, apple: answer }, now())) answer = await shop.move();
      remember({ apple: answer, moving: false });
    } else remember({ apple: answer });
  }

  async function readAccount(token: string): Promise<boolean> {
    const account = await server.account(token);
    if (account) remember({ account, customer: account.id, unpaid: [] });
    else {
      await keep.setToken(null);
      remember({ account: null, unpaid: unpaid(state.memory, now()) });
    }
    return !!account;
  }

  /** After a purchase or a move, so that the website knows at once. It finds out by itself otherwise. */
  async function tell(token: string): Promise<void> {
    try {
      await server.recheck(token);
      await readAccount(token);
    } catch (error) {
      console.warn(error);
    }
  }

  async function ask(): Promise<void> {
    let failed = false;
    let token: string | null = null;
    try {
      token = await keep.token();
      if (token) {
        if (!(await readAccount(token))) set({ said: SIGNED_OUT });
      } else if (state.memory.account || state.memory.unpaid?.length) remember({ account: null, unpaid: unpaid(state.memory, now()) });
    } catch (error) {
      console.warn(error);
      failed = true;
    }
    try {
      const { moving, account } = state.memory;
      await settle(!isOpen(state.memory, now()), failed ? null : account);
      if (token && moving && state.memory.account) await tell(token);
    } catch (error) {
      console.warn(error);
      failed = true;
    }
    if (failed) lastTry = -Infinity;
  }

  function refresh(): Promise<void> {
    // Whatever is being done ends with an answer of its own.
    if (state.doing) return Promise.resolve();
    // Time alone can end a subscription.
    if (state.status !== "starting") decide();
    if (now() - lastTry < AGAIN && state.status === "open") return refreshing ?? Promise.resolve();
    lastTry = now();
    return (refreshing ??= ask().then(decide).finally(() => { refreshing = undefined; }));
  }

  /** What the store says now. What is known stays when it can't be reached, and the next look asks again. */
  const again = () => (refreshing ??= settle(true).catch((error: unknown) => { console.warn(error); lastTry = -Infinity; }).then(decide).finally(() => { refreshing = undefined; }));

  async function act(doing: Doing, failed: string, what: () => Promise<string>): Promise<void> {
    if (state.doing) return;
    set({ doing, said: "" });
    let said: string;
    try {
      // One that is under way would write over the outcome.
      await refreshing;
      said = await what();
    } catch (error) {
      console.warn(error);
      said = failed;
    }
    set({ doing: null, said });
    decide();
    if (ended) { ended = false; void refresh(); }
  }

  /** Signed out on this phone, whatever the server and RevenueCat can be told right now. */
  async function leave(): Promise<void> {
    ordered = false;
    await keep.setToken(null);
    remember({ account: null, apple: null, customer: null, moving: false, unpaid: [], ...(state.memory.ordered && { ordered: { ...state.memory.ordered, left: true } }) });
    // Tried again at the next look when it fails.
    await settle().catch(console.warn);
  }

  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    start() {
      return (started ??= (async () => {
        set({ memory: readMemory(keep.memory()) });
        ordered = !!state.memory.ordered && !state.memory.ordered.left;
        if (isOpen(state.memory, now())) decide();
        shop.start(state.memory.customer ?? null, (apple) => {
          if (state.doing || refreshing) return;
          const known = state.memory.apple;
          if (known && apple.at < known.at) return;
          // Two answers of one moment that don't agree, and neither says which came first: one may be from before a purchase was moved away.
          if (known && apple.at === known.at) {
            if (JSON.stringify(apple) !== JSON.stringify(known)) void again();
            return;
          }
          remember({ apple });
          decide();
        });
        await Promise.race([refresh(), wait(PATIENCE)]);
        if (state.status === "starting") decide();
      })());
    },
    refresh,
    async loadOffers() {
      set({ offers: "loading" });
      try {
        const offers = await shop.offers();
        set({ offers: offers.length ? offers : "failed" });
      } catch (error) {
        console.warn(error);
        set({ offers: "failed" });
      }
    },
    buy: (plan) => act("buying", "The App Store couldn't finish that. You can check your purchases with “Restore purchases” before you try again.", async () => {
      // They may have paid on the website since, or the server may not have answered yet.
      const token = await keep.token();
      if (token) {
        let known: boolean;
        try {
          let found = await server.recheck(token);
          if (found === "later") {
            await wait(LATER_MS);
            found = await server.recheck(token);
          }
          if (found === "pending") return "A payment you made on our website is still on its way, so nothing was bought. Pinpoints opens once it's confirmed.";
          if (found === "later" || found === "unknown") throw new Error(`The server can't say: ${found}`);
          known = await readAccount(token);
        } catch (error) {
          console.warn(error);
          return "We couldn't check your account, so nothing was bought. Check your connection and try again.";
        }
        if (!known) return owed() ? SIGN_IN_TO_FIX : "You've been signed out, so nothing was bought. Sign in again first, or press the button once more to subscribe without signing in.";
      }
      // Under the wrong name the purchase would be recorded for somebody else.
      await settle(true);
      if (isOpen(state.memory, now())) return "You're already subscribed.";
      // What was ordered may have come through and ended, so this is asked of what is known now.
      if (state.memory.ordered && !delivered(state.memory, now())) return NOT_YET;
      if (owed()) return SIGN_IN_TO_FIX;
      if (retrying(state.memory, now()).length) return "You already have a subscription, and its last payment didn't go through. Fix that payment instead, so that you don't pay twice.";
      if (!token && state.memory.customer) {
        // Their session ran out, and they chose to go on without it.
        remember({ customer: null });
        await settle();
      }
      const answer = await shop.buy(plan);
      // Apple also says this when it ended the purchase itself.
      if (answer === "cancelled") return "The purchase was cancelled, so you haven't been charged. If you didn't cancel it, try again in a few minutes.";
      ordered = true;
      if (answer === "pending") {
        remember({ ordered: { plan, at: now() } });
        return "Your purchase is waiting for approval. Pinpoints opens once it's approved.";
      }
      remember({ apple: answer });
      if (!appleOpen(state.memory, now())) {
        remember({ ordered: { plan, at: now() } });
        return "Apple took your order, but it hasn't come through yet. Don't buy again. Press “Restore purchases” in a few minutes.";
      }
      if (token) await tell(token);
      return "";
    }),
    restore: () => act("restoring", "We couldn't reach the App Store. Check your connection and try again.", async () => {
      await settle();
      remember({ apple: await shop.restore() });
      const token = await keep.token();
      if (token) await tell(token);
      if (appleOpen(state.memory, now())) return "Your subscription is back.";
      if (!isOpen(state.memory, now()) && retrying(state.memory, now()).length) return "We found your subscription, but its last payment didn't go through.";
      // What the website sold opens it, or else only the plan over there does.
      if (bundledUntil(state.memory, now()) !== null && !accountOpen({ ...state.memory, account: { ...state.memory.account!, bundledUntil: 0 } }, now())) return "There's no subscription with Apple to restore. Your Vacation Price Tracker plan is what opens Pinpoints here.";
      return isOpen(state.memory, now()) ? "There's no subscription with Apple to restore. The one from our website is what opens Pinpoints here." : "We found no active subscription for the Apple Account on this iPhone. If you subscribed on the website, sign in instead.";
    }),
    check: () => act("checking", "We couldn't check your payment. Check your connection and try again.", async () => {
      // Either may be the one that was paid, so both are asked, whatever the first one does.
      let problem = "";
      try {
        const token = await keep.token();
        if (token && !(await readAccount(token))) problem = SIGNED_OUT;
      } catch (error) {
        console.warn(error);
        problem = "We couldn't check your account. Check your connection and try again.";
      }
      await settle(true);
      if (isOpen(state.memory, now())) return "";
      if (owed()) return SIGN_IN_TO_FIX;
      // Or it came through and is over by now.
      if (!problem && state.memory.ordered && !retrying(state.memory, now()).length) return delivered(state.memory, now()) ? "" : NOT_YET;
      return problem || "The payment hasn't gone through yet. It can take a few minutes after you fix it.";
    }),
    startOver: () => act("checking", "We couldn't check your purchase. Check your connection and try again.", async () => {
      await settle(true);
      if (!isOpen(state.memory, now())) {
        ordered = false;
        remember({ ordered: undefined });
      }
      return "";
    }),
    signIn: (provider) => act("signing in", "Sign-in didn't work. Check your connection and try again.", async () => {
      const answer = await login(provider);
      if (typeof answer === "string") return answer === "not-open" ? NOT_OPEN : SIGN_IN_RESULT[answer]!;
      const token = await server.trade(provider, answer.code, answer.verifier);
      if (token === false) return NOT_OPEN;
      if (!token) return SIGN_IN_RESULT["expired"]!;
      if (!(await readAccount(token))) throw new Error("Signed in to nothing");
      await keep.setToken(token);
      const had = appleOpen(state.memory, now());
      try {
        await settle(false, state.memory.account);
        if (had) await tell(token);
      } catch (error) {
        // They are signed in, and the purchase is moved at the next look.
        console.warn(error);
        lastTry = -Infinity;
      }
      set({ thanks: null });
      if (isOpen(state.memory, now())) return "You're signed in. Your subscription works here and on the website.";
      if (retrying(state.memory, now()).length) return "You're signed in, but the last payment for your subscription didn't go through.";
      return had ? "You're signed in, but the subscription on this iPhone belongs to the other account you used here. Sign out and use that one, or press “Restore purchases” to move it to this account." : "You're signed in, but this account has no subscription. If you signed in another way the first time, sign out and use that one.";
    }),
    signOut: () => act("signing out", "We couldn't sign you out. Please try again.", async () => {
      const token = await keep.token();
      if (token) await server.signOut(token).catch(console.warn);
      await leave();
      return "You're signed out.";
    }),
    remove: () => act("deleting", "Your account may not have been deleted. Check your connection and try again.", async () => {
      const token = await keep.token();
      if (!token) return "You're signed out.";
      await server.remove(token);
      await leave();
      return "Your account is deleted. If you subscribed with Apple, that goes on until you cancel it with Apple. “Restore purchases” opens Pinpoints with it again.";
    }),
    later: () => set({ thanks: null }),
    hush: () => { if (state.said) set({ said: "" }); },
  };
}
