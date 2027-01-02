import { beforeEach, expect, test, vi } from "vitest";
import { access } from "../../../web/e2e/atlas/contract.json";
import type { Subscription } from "../../../web/src/account/words.ts";
import { type AccountAnswer, type AppleAnswer, readMemory } from "./pass.ts";
import { type Keep, type Login, makePay, type Shop } from "./pay.ts";
import { LATER_MS, makeServer, type Server } from "./server.ts";
import { NOT_OPEN } from "./words.ts";

const DAY = 86_400;
let now: number;
let online: boolean;
const sub = (over: Partial<Subscription> = {}): Subscription => ({ store: "app_store", plan: "monthly", trial: false, expiresAt: now + 30 * DAY, willRenew: true, paymentProblem: false, ...over });

/** RevenueCat and our server as they behave, small enough to follow. */
class World {
  /** What each RevenueCat customer owns. null is the phone's anonymous one. */
  owned = new Map<string | null, Subscription[]>([[null, []]]);
  /** Accounts that already had an anonymous customer merged in, so another one isn't. */
  merged = new Set<string>();
  user: string | null = null;
  web: Subscription[] = [];
  session: string | null = null;
  signedIn = true;
  /** Whose account the sign-in opens. */
  who = "a";
  kept: { token: string | null; memory: string | null } = { token: null, memory: null };
  buying: "ok" | "cancelled" | "pending" | "error" = "ok";
  loginSays: Awaited<ReturnType<Login>> = { code: "c", verifier: "v" };
  calls: string[] = [];
  /** What the server says next about a payment on the website. */
  website: ("pending" | "later" | "unknown" | null)[] = [];
  changed: (answer: AppleAnswer) => void = () => {};

  /** What RevenueCat remembers for five minutes, without asking. */
  cache: { who: string | null; answer: AppleAnswer } | null = null;

  net() { if (!online) throw new Error("offline"); }
  mine = (): AppleAnswer => {
    const answer = { at: now, subscriptions: this.owned.get(this.user) ?? [] };
    this.cache = { who: this.user, answer };
    return answer;
  };
  /** "Transfer to new App User ID". */
  take(): AppleAnswer {
    const all = [...this.owned.entries()].filter(([who]) => who !== this.user).flatMap(([who, subs]) => { this.owned.set(who, []); return subs; });
    this.owned.set(this.user, [...(this.owned.get(this.user) ?? []), ...all]);
    return this.mine();
  }

  shop: Shop = {
    start: (account, changed) => { this.user = account; this.changed = changed; },
    offers: async () => { this.net(); return [{ plan: "monthly", price: "$1", trialDays: 14 }]; },
    buy: async (plan) => {
      this.calls.push(`buy ${plan} as ${this.user}`);
      this.net();
      if (this.buying === "error") throw new Error("no");
      if (this.buying !== "ok") return this.buying;
      this.owned.set(this.user, [sub({ plan })]);
      return this.mine();
    },
    restore: async () => { this.net(); this.calls.push("restore"); return this.take(); },
    move: async () => { this.net(); this.calls.push("move"); return this.take(); },
    purchases: async () => { this.net(); return this.cache?.who === this.user && now - this.cache.answer.at < 300 ? this.cache.answer : this.mine(); },
    fresh: async () => { this.net(); return this.mine(); },
    account: async () => this.user,
    signIn: async (account) => {
      this.net();
      if (this.user === null && !this.merged.has(account)) {
        this.owned.set(account, [...(this.owned.get(account) ?? []), ...(this.owned.get(null) ?? [])]);
        this.owned.set(null, []);
        this.merged.add(account);
      }
      this.user = account;
      return this.mine();
    },
    signOut: async () => { this.net(); this.user = null; this.owned.delete("old"); return { at: now, subscriptions: [] }; },
  };
  server: Server = {
    trade: async () => { this.net(); this.signedIn = true; return this.session ?? "t"; },
    account: async (): Promise<AccountAnswer | null> => {
      this.net();
      const subscriptions = [...this.web, ...(this.owned.get(this.who) ?? [])];
      return this.signedIn ? { at: now, id: this.who, identities: [{ provider: "apple", email: null }], access: subscriptions.length > 0, free: false, subscriptions } : null;
    },
    recheck: async () => { this.net(); this.calls.push("recheck"); return this.website.shift() ?? null; },
    signOut: async () => { this.net(); this.calls.push("sign out"); },
    remove: async () => { this.net(); this.owned.delete("a"); this.calls.push("remove"); },
  };
  keep: Keep = {
    token: async () => this.kept.token, setToken: async (t) => { this.kept.token = t; },
    memory: () => this.kept.memory, setMemory: (t) => { this.kept.memory = t; },
  };
  /** Opening the app. A second one is the app opened again. */
  open = () => makePay({ shop: this.shop, server: this.server, login: async () => this.loginSays, keep: this.keep, now: () => now, wait: (ms) => new Promise((done) => { if (ms === 10_000) setTimeout(done, 20); }) });
}

let world: World;
beforeEach(() => {
  now = 1_800_000_000;
  online = true;
  world = new World();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

test("nobody gets in without paying, and buying opens it and then offers an account", async () => {
  const pay = world.open();
  expect(pay.get().status).toBe("starting");
  await pay.start();
  expect(pay.get().status).toBe("shut");
  await pay.buy("yearly");
  expect(pay.get()).toMatchObject({ status: "open", thanks: "offer", doing: null, said: "" });
  expect(world.calls).toEqual(["buy yearly as null"]);
  pay.later();
  expect(pay.get()).toMatchObject({ status: "open", thanks: null });
});

test("signing in after paying moves the purchase to the account and tells the website", async () => {
  const pay = world.open();
  await pay.start();
  await pay.buy("monthly");
  await pay.signIn("apple");
  expect(world.owned.get("a")).toHaveLength(1);
  expect(world.calls).toEqual(["buy monthly as null", "recheck"]);
  expect(world.kept.token).toBe("t");
  expect(pay.get()).toMatchObject({ status: "open", thanks: null, memory: { account: { id: "a", access: true }, moving: false } });
});

test("bundled access ends to the second in an app that stays open", async () => {
  const until = now + 100;
  const waits: number[] = [];
  let ring = () => {};
  const account = world.server.account;
  world.server.account = async (token) => ({ ...(await account(token))!, access: true, bundledUntil: until });
  world.kept.token = "t";
  const pay = makePay({ shop: world.shop, server: world.server, login: async () => "cancelled", keep: world.keep, now: () => now, wait: (ms) => new Promise((done) => { if (ms !== 10_000) { waits.push(ms); ring = done; } }) });
  await pay.start();
  expect([pay.get().status, waits]).toEqual(["open", [100_000]]);
  // Too early, as a clock can be, so it waits for the rest.
  now = until - 1;
  ring();
  await vi.waitFor(() => expect(waits).toEqual([100_000, 1000]));
  expect(pay.get().status).toBe("open");
  now = until;
  ring();
  await vi.waitFor(() => expect(pay.get().status).toBe("shut"));
  expect(waits).toHaveLength(2);
});

test("bundled access that was renewed opens again at once, also when it ended during something else", async () => {
  for (const busy of [false, true]) {
    now = 1_800_000_000;
    world = new World();
    let until = now + 100;
    let ring = () => {};
    let answer = () => {};
    const account = world.server.account;
    world.server.account = async (token) => ({ ...(await account(token))!, access: true, bundledUntil: until });
    world.kept.token = "t";
    if (busy) world.shop.restore = () => new Promise((_, fail) => { answer = () => fail(new Error("no")); });
    const pay = makePay({ shop: world.shop, server: world.server, login: async () => "cancelled", keep: world.keep, now: () => now, wait: (ms) => new Promise((done) => { if (ms !== 10_000) ring = done; }) });
    await pay.start();
    const restoring = busy ? pay.restore() : undefined;
    now = until;
    until = now + 1000;
    ring();
    await new Promise((done) => setTimeout(done));
    // Something slow doesn't keep it open.
    if (busy) expect(pay.get()).toMatchObject({ status: "shut", doing: "restoring" });
    answer();
    await restoring;
    await vi.waitFor(() => expect([pay.get().status, pay.get().memory.account?.bundledUntil]).toEqual(["open", until]));
  }
});

test("a subscription of their own keeps the app open when bundled access ends during something else", async () => {
  const until = now + 100;
  let ring = () => {};
  let answer = () => {};
  const account = world.server.account;
  world.server.account = async (token) => ({ ...(await account(token))!, access: true, bundledUntil: until });
  world.kept.token = "t";
  world.web = [sub({ store: "stripe" })];
  world.shop.restore = () => new Promise((_, fail) => { answer = () => fail(new Error("no")); });
  const pay = makePay({ shop: world.shop, server: world.server, login: async () => "cancelled", keep: world.keep, now: () => now, wait: (ms) => new Promise((done) => { if (ms !== 10_000) ring = done; }) });
  await pay.start();
  const restoring = pay.restore();
  now = until;
  ring();
  await new Promise((done) => setTimeout(done));
  expect(pay.get()).toMatchObject({ status: "open", doing: "restoring" });
  answer();
  await restoring;
  expect(pay.get().status).toBe("open");
});

test("an app that stays open shuts when the last of what opened it ends, also during something else", async () => {
  const T = 1_800_000_100;
  const own = (over: Partial<Subscription>) => sub({ expiresAt: T + 30, willRenew: false, ...over });
  const cases: [name: string, bundled: number | undefined, web: Subscription[], apple: Subscription[], shuts: number][] = [
    ["website after bundled", T, [own({ store: "stripe" })], [], T + 30],
    ["Apple after bundled", T, [], [own({})], T + 30],
    ["failed payment after bundled", T, [own({ store: "stripe", willRenew: true, paymentProblem: true })], [], T + 30],
    ["bundled after website", T + 60, [own({ store: "stripe" })], [], T + 60],
    ["both at once", T + 30, [own({ store: "stripe" })], [], T + 30],
    ["one that should renew", T, [own({ store: "stripe", willRenew: true })], [], T + 30 + 86_400],
    ["only Apple", undefined, [], [own({})], T + 30],
  ];
  for (const busy of [false, true]) for (const [name, bundledUntil, web, apple, shuts] of cases) {
    now = 1_800_000_000;
    online = true;
    world = new World();
    world.web = web;
    world.owned.set("a", apple);
    if (bundledUntil !== undefined) { world.kept.token = "t"; const { account } = world.server; world.server.account = async (token) => ({ ...(await account(token))!, access: true, bundledUntil }); }
    else world.owned.set(null, apple);
    let answer = () => {};
    world.shop.restore = () => new Promise((_, fail) => { answer = () => fail(new Error("no")); });
    const alarms: { at: number; ring: () => void }[] = [];
    const pay = makePay({ shop: world.shop, server: world.server, login: async () => "cancelled", keep: world.keep, now: () => now, wait: (ms) => new Promise((ring) => { if (ms !== 10_000) alarms.push({ at: now + ms / 1000, ring }); }) });
    const turn = () => new Promise((done) => setTimeout(done));
    await pay.start();
    online = false;
    const restoring = busy ? pay.restore() : undefined;
    for (const [at, status] of [[T - 1, "open"], [shuts - 1, "open"], [shuts, "shut"], [shuts + 60, "shut"]] as const) {
      now = at;
      for (const alarm of alarms.splice(0)) if (alarm.at <= now) alarm.ring(); else alarms.push(alarm);
      await turn();
      expect(pay.get().status, `${name}${busy ? ", busy" : ""}, ${at - T}`).toBe(status);
    }
    answer();
    await restoring;
    expect(pay.get().status, name).toBe("shut");
  }
});

/** The app with a clock that is moved by hand. `alarms` has every wait for an end. */
function byHand() {
  const alarms: { ms: number; ring: () => void }[] = [];
  const pay = makePay({ shop: world.shop, server: world.server, login: async () => world.loginSays, keep: world.keep, now: () => now, wait: (ms) => new Promise((ring) => { if (ms !== 10_000) alarms.push({ ms, ring }); }) });
  return { pay, alarms, turn: () => new Promise((done) => setTimeout(done)) };
}

test("access that ends while the app is already asking is asked about once more", async () => {
  const T = now + 700;
  let bundledUntil = T;
  let hold: Promise<void> | undefined;
  const { account } = world.server;
  world.server.account = async (token) => { const answer = { ...(await account(token))!, access: true, bundledUntil }; await hold; return answer; };
  world.kept.token = "t";
  const { pay, alarms, turn } = byHand();
  await pay.start();
  now = T - 10;
  let answer = () => {};
  hold = new Promise((done) => { answer = done; });
  const looking = pay.refresh();
  await turn();
  // Renewed after the server had answered.
  bundledUntil = T + 1000;
  now = T;
  alarms[0]!.ring();
  await turn();
  expect(pay.get().status).toBe("shut");
  hold = undefined;
  answer();
  await looking;
  await vi.waitFor(() => expect(pay.get().status).toBe("open"));
});

test("there is one wait for each end, never longer than a timer can, and none left from another account", async () => {
  world.kept.token = "t";
  world.web = [sub({ store: "stripe", willRenew: false, expiresAt: now + 40 * DAY })];
  const { pay, alarms, turn } = byHand();
  await pay.start();
  now += 20 * 60;
  await pay.refresh();
  await pay.refresh();
  expect(alarms.map((a) => a.ms)).toEqual([2 ** 31 - 1]);
  // It rings long before the end, and waits for the rest.
  now += (2 ** 31 - 1) / 1000;
  alarms[0]!.ring();
  await vi.waitFor(() => expect(alarms).toHaveLength(2));
  expect(pay.get().status).toBe("open");
  expect(Math.abs(now + alarms[1]!.ms / 1000 - (1_800_000_000 + 40 * DAY))).toBeLessThan(0.01);
  // Another account's access ends later. The old wait does nothing then.
  await pay.signOut();
  expect(pay.get().status).toBe("shut");
  world.web = [sub({ store: "stripe", willRenew: false })];
  await pay.signIn("apple");
  expect([pay.get().status, alarms.length]).toEqual(["open", 3]);
  now += 20 * 60;
  let asked = 0;
  const { account } = world.server;
  world.server.account = async (token) => { asked++; return account(token); };
  alarms[1]!.ring();
  await turn();
  expect([pay.get().status, asked, alarms.length]).toEqual(["open", 0, 3]);
});

test("someone who isn't invited yet is told so, whichever way they sign in", async () => {
  const pay = world.open();
  await pay.start();
  world.loginSays = "not-open";
  await pay.signIn("google");
  expect(pay.get().said).toBe(NOT_OPEN);
  world.loginSays = { code: "c", verifier: "v" };
  world.server.trade = async () => false;
  await pay.signIn("apple");
  expect(pay.get().said).toBe(NOT_OPEN);
  expect(world.kept.token).toBeNull();
});

test("an account that already had a purchase merged in gets this one moved to it", async () => {
  world.merged.add("a");
  const pay = world.open();
  await pay.start();
  await pay.buy("monthly");
  await pay.signIn("google");
  expect(world.calls).toEqual(["buy monthly as null", "move", "recheck"]);
  expect(world.owned.get("a")).toHaveLength(1);
  expect(pay.get().status).toBe("open");
});

test("a move that fails is finished the next time the app opens, and nobody is locked out meanwhile", async () => {
  world.merged.add("a");
  const pay = world.open();
  await pay.start();
  await pay.buy("monthly");
  const { move } = world.shop;
  world.shop.move = async () => { throw new Error("no"); };
  await pay.signIn("apple");
  expect(pay.get()).toMatchObject({ status: "open", memory: { moving: true } });
  world.shop.move = move;
  const again = world.open();
  await again.start();
  expect(world.owned.get("a")).toHaveLength(1);
  expect(again.get()).toMatchObject({ status: "open", memory: { moving: false, account: { access: true } } });
});

test("a website subscriber signs in and gets in, without being sold anything", async () => {
  world.web = [sub({ store: "stripe" })];
  const pay = world.open();
  await pay.start();
  expect(pay.get().status).toBe("shut");
  await pay.signIn("google");
  expect(pay.get()).toMatchObject({ status: "open", thanks: null });
  expect(world.calls).toEqual([]);
});

test("signed in with no subscription: it says so, and a purchase goes to the account", async () => {
  const pay = world.open();
  await pay.start();
  await pay.signIn("google");
  expect(pay.get()).toMatchObject({ status: "shut", said: expect.stringContaining("no subscription") });
  await pay.buy("monthly");
  expect(world.calls).toEqual(["recheck", "buy monthly as a", "recheck"]);
  expect(pay.get()).toMatchObject({ status: "open", thanks: "done" });
});

test("a sign-in that RevenueCat didn't hear of is put right before anything is bought", async () => {
  const pay = world.open();
  await pay.start();
  const { signIn } = world.shop;
  world.shop.signIn = async () => { throw new Error("no"); };
  await pay.signIn("google");
  await pay.buy("monthly");
  expect(world.calls).not.toContainEqual(expect.stringContaining("buy"));
  world.shop.signIn = signIn;
  await pay.buy("monthly");
  expect(world.calls).toEqual(["recheck", "recheck", "buy monthly as a", "recheck"]);
});

test.each([["cancelled", "charged"], ["pending", "approval"], ["error", "Restore"]] as const)("a purchase that is %s says so and opens nothing", async (how, says) => {
  world.buying = how;
  const pay = world.open();
  await pay.start();
  await pay.buy("monthly");
  expect(pay.get()).toMatchObject({ status: "shut", thanks: null, doing: null, said: expect.stringContaining(says) });
});

test("a purchase approved later opens the app by itself", async () => {
  world.buying = "pending";
  const pay = world.open();
  await pay.start();
  await pay.buy("monthly");
  now++;
  world.changed({ at: now, subscriptions: [sub()] });
  expect(pay.get()).toMatchObject({ status: "open", thanks: "offer", said: "" });
  pay.later();
  world.changed({ at: now, subscriptions: [sub()] });
  expect(pay.get().thanks).toBeNull();
});

test("one approved while the app looks is thanked for as well, once", async () => {
  for (const look of ["refresh", "restore"] as const) {
    world = new World();
    world.buying = "pending";
    const pay = world.open();
    await pay.start();
    await pay.buy("monthly");
    world.owned.set(null, [sub()]);
    await pay[look]();
    expect(pay.get()).toMatchObject({ status: "open", thanks: "offer" });
    pay.later();
    world.changed({ at: now, subscriptions: [sub()] });
    expect(pay.get().thanks).toBeNull();
  }
});

test("a purchase that waits for approval is never ordered twice, also after the app was closed", async () => {
  world.buying = "pending";
  let pay = world.open();
  await pay.start();
  await pay.buy("yearly");
  expect(pay.get().memory.ordered).toEqual({ plan: "yearly", at: now });
  await pay.buy("yearly");
  expect(pay.get()).toMatchObject({ status: "shut", said: expect.stringContaining("don't buy again") });
  pay = world.open();
  await pay.start();
  await pay.buy("monthly");
  await pay.check();
  expect(pay.get()).toMatchObject({ status: "shut", said: expect.stringContaining("hasn't been confirmed") });
  expect(world.calls.filter((c) => c.startsWith("buy"))).toEqual(["buy yearly as null"]);
  // Approved while the app was closed: thanked for, and no longer waited for.
  world.owned.set(null, [sub({ plan: "yearly" })]);
  pay = world.open();
  await pay.start();
  expect(pay.get()).toMatchObject({ status: "open", thanks: "offer" });
  expect(pay.get().memory.ordered).toBeUndefined();
});

test("one that came through and is over again doesn't stand in the way of a new one", async () => {
  world.buying = "pending";
  let pay = world.open();
  await pay.start();
  await pay.buy("monthly");
  now += 20 * DAY;
  world.owned.set(null, [sub({ expiresAt: now - 2 * DAY, willRenew: false })]);
  await pay.check();
  expect(pay.get()).toMatchObject({ status: "shut", said: "" });
  expect(pay.get().memory.ordered).toBeUndefined();
  pay = world.open();
  await pay.start();
  expect(pay.get().status).toBe("shut");
  expect(pay.get().memory.ordered).toBeUndefined();
  world.buying = "ok";
  await pay.buy("monthly");
  expect(pay.get().status).toBe("open");
});

test("one that wasn't approved can be given up, unless it came through or nobody can say", async () => {
  world.buying = "pending";
  const pay = world.open();
  await pay.start();
  await pay.buy("monthly");
  online = false;
  await pay.startOver();
  expect(pay.get()).toMatchObject({ said: expect.stringContaining("couldn't check"), memory: { ordered: { plan: "monthly" } } });
  online = true;
  await pay.startOver();
  expect(pay.get()).toMatchObject({ status: "shut", said: "" });
  await pay.buy("yearly");
  expect(world.calls.filter((c) => c.startsWith("buy"))).toHaveLength(2);
  world.owned.set(null, [sub()]);
  await pay.startOver();
  expect(pay.get().status).toBe("open");
});

test("an order that Apple took but hasn't delivered isn't placed again", async () => {
  const buy = world.shop.buy;
  world.shop.buy = async (plan) => { await buy(plan); world.owned.set(null, []); return { at: now, subscriptions: [] }; };
  const pay = world.open();
  await pay.start();
  await pay.buy("monthly");
  await pay.buy("monthly");
  expect(world.calls).toEqual(["buy monthly as null"]);
});

test("an order kept in a damaged way is dropped, and the rest stays", () => {
  const memory = { apple: { at: 1, subscriptions: [] }, account: null };
  for (const ordered of [5, null, { plan: "weekly", at: 1 }, { plan: "monthly" }]) expect(readMemory(JSON.stringify({ ...memory, ordered }))).toEqual(memory);
  expect(readMemory(JSON.stringify({ ...memory, ordered: { plan: "monthly", at: 2 } })).ordered).toEqual({ plan: "monthly", at: 2 });
});

test("signing out forgets a purchase that was waiting", async () => {
  world.buying = "pending";
  const pay = world.open();
  await pay.start();
  await pay.signIn("google");
  await pay.buy("monthly");
  await pay.signOut();
  // Also by the app opened again. Nothing else is ordered meanwhile, as the Apple Account is still the same.
  const again = world.open();
  await again.start();
  await again.buy("monthly");
  expect(world.calls.filter((c) => c.startsWith("buy"))).toHaveLength(1);
  now++;
  world.changed({ at: now, subscriptions: [sub()] });
  expect(again.get()).toMatchObject({ status: "open", thanks: null });
});

test("a website payment that failed isn't forgotten with the session", async () => {
  const failed = sub({ store: "stripe", expiresAt: now - 60, paymentProblem: true });
  const { account } = world.server;
  world.server.account = async (token) => { const answer = await account(token); return answer && { ...answer, access: !world.web.some((s) => s.paymentProblem) }; };
  world.kept.token = "t";
  world.web = [failed];
  const pay = world.open();
  await pay.start();
  world.signedIn = false;
  await pay.buy("monthly");
  await pay.buy("monthly");
  expect(pay.get()).toMatchObject({ status: "shut", said: expect.stringContaining("Sign in again") });
  const later = world.open();
  await later.start();
  await later.check();
  expect(later.get().said).toContain("Sign in again");
  await later.buy("monthly");
  expect(world.calls).not.toContainEqual(expect.stringContaining("buy"));
  // The store gave up, so there is nothing left to pay twice.
  now += 22 * DAY;
  await later.refresh();
  expect(later.get().memory.unpaid).toEqual([]);
  await later.buy("monthly");
  expect(world.calls.filter((c) => c !== "recheck")).toEqual(["buy monthly as null"]);
  later.later();
  await later.signIn("google");
  expect(later.get().memory.unpaid).toEqual([]);
});

test("a payment fixed with Apple counts even when our server can't be reached", async () => {
  world.kept.token = "t";
  const pay = world.open();
  world.owned.set("a", [sub({ expiresAt: now - 60, paymentProblem: true })]);
  await pay.start();
  world.server.account = async () => { throw new Error("down"); };
  await pay.check();
  expect(pay.get()).toMatchObject({ status: "shut", said: expect.stringContaining("couldn't check your account") });
  world.owned.set("a", [sub()]);
  await pay.check();
  expect(pay.get()).toMatchObject({ status: "open", said: "" });
});

test("restoring finds a purchase, or says that there is none", async () => {
  const pay = world.open();
  await pay.start();
  await pay.restore();
  expect(pay.get()).toMatchObject({ status: "shut", said: expect.stringContaining("no active subscription") });
  world.owned.set("old", [sub()]);
  await pay.restore();
  expect(pay.get().status).toBe("open");
});

test("with no connection a subscriber still gets in, for a day past a renewal and no longer", async () => {
  await world.open().start();
  const pay = world.open();
  await pay.start();
  await pay.buy("monthly");
  online = false;
  now += 30.5 * DAY;
  const later = world.open();
  await later.start();
  expect(later.get().status).toBe("open");
  now += DAY;
  // Coming back to the app is enough to notice.
  await later.refresh();
  expect(later.get().status).toBe("shut");
});

test("with no connection and nothing known, the pay screen shows and opens by itself later", async () => {
  world.web = [sub({ store: "stripe" })];
  world.kept.token = "t";
  online = false;
  const pay = world.open();
  await pay.start();
  expect(pay.get().status).toBe("shut");
  online = true;
  await pay.refresh();
  expect(pay.get().status).toBe("open");
});

test("an answer that never comes doesn't keep the app from starting", async () => {
  world.shop.purchases = () => new Promise(() => {});
  const pay = world.open();
  await pay.start();
  expect(pay.get().status).toBe("shut");
});

test("a subscription that ended shuts the app at the next look", async () => {
  const pay = world.open();
  await pay.start();
  await pay.buy("monthly");
  world.owned.set(null, [sub({ expiresAt: now + 100, willRenew: false })]);
  now += 3600;
  await pay.refresh();
  expect(pay.get().status).toBe("shut");
});

test("a renewal that fails shuts the app until it is paid, and nothing is sold meanwhile", async () => {
  const pay = world.open();
  await pay.start();
  await pay.buy("monthly");
  pay.later();
  world.calls = [];
  world.owned.set(null, [sub({ expiresAt: now + 100, paymentProblem: true })]);
  now += 60;
  await pay.check();
  // Paid for until then.
  expect(pay.get().status).toBe("open");
  now += 60;
  await pay.refresh();
  expect(pay.get().status).toBe("shut");
  await pay.buy("monthly");
  expect(pay.get().said).toMatch(/don't pay twice/);
  await pay.restore();
  expect(pay.get().said).toMatch(/last payment didn't go through/);
  await pay.check();
  expect(pay.get().status).toBe("shut");
  expect(pay.get().said).toMatch(/hasn't gone through yet/);
  expect(world.calls).toEqual(["restore"]);
  world.owned.set(null, [sub()]);
  await pay.check();
  // Fixed, not newly subscribed, so no thanks.
  expect(pay.get()).toMatchObject({ status: "open", thanks: null, said: "" });
});

test("a website payment that fails shuts the app too, sells nothing, and opens it once paid", async () => {
  world.kept.token = "t";
  const server = world.server.account;
  world.server.account = async (token) => { const answer = await server(token); return answer && { ...answer, access: !world.web.some((s) => s.paymentProblem) }; };
  world.web = [sub({ store: "stripe" })];
  const pay = world.open();
  await pay.start();
  expect(pay.get().status).toBe("open");
  world.web = [sub({ store: "stripe", expiresAt: now + 60, paymentProblem: true })];
  now += 3600;
  await pay.refresh();
  expect(pay.get().status).toBe("shut");
  await pay.buy("monthly");
  expect(world.calls).not.toContainEqual(expect.stringContaining("buy"));
  world.web = [sub({ store: "stripe" })];
  await pay.check();
  expect(pay.get().status).toBe("open");
});

test("signing out forgets the account and shuts the app, also with no connection", async () => {
  const pay = world.open();
  await pay.start();
  await pay.buy("monthly");
  await pay.signIn("apple");
  online = false;
  await pay.signOut();
  expect(world.kept.token).toBeNull();
  expect(pay.get()).toMatchObject({ status: "shut", said: "You're signed out.", memory: { account: null } });
  online = true;
  await pay.refresh();
  // The purchase stays with the account until someone asks for it here.
  expect(world.user).toBeNull();
  expect(pay.get().status).toBe("shut");
  expect(world.owned.get("a")).toHaveLength(1);
});

test("a session that ended elsewhere signs this phone out and says so", async () => {
  world.web = [sub({ store: "stripe" })];
  const pay = world.open();
  await pay.start();
  await pay.signIn("google");
  world.signedIn = false;
  now += 3600;
  await pay.refresh();
  expect(world.kept.token).toBeNull();
  expect(pay.get()).toMatchObject({ status: "shut", said: expect.stringContaining("signed out") });
});

test("an Apple subscriber whose session ran out stays in, and signs in again when they like", async () => {
  const pay = world.open();
  await pay.start();
  await pay.buy("monthly");
  await pay.signIn("apple");
  world.signedIn = false;
  now += 25 * DAY;
  const later = world.open();
  await later.start();
  expect(world.kept.token).toBeNull();
  expect(later.get()).toMatchObject({ status: "open", memory: { account: null, customer: "a" } });
  expect(world.user).toBe("a");
  await later.signIn("apple");
  expect(later.get()).toMatchObject({ status: "open", memory: { account: { access: true } } });
});

test.each(["none", "included", "website"])("Restore elsewhere leaves the former phone only its own access: %s", async (remaining) => {
  world.kept.token = "t";
  world.owned.set("a", [sub()]);
  await world.open().start();
  const old = world.cache!.answer;

  // Another phone restores the same purchase to its signed-in account.
  const other = new World();
  other.who = "b";
  other.kept.token = "other";
  other.owned = world.owned;
  const recipient = other.open();
  await recipient.start();
  await recipient.restore();
  expect(recipient.get().status).toBe("open");
  expect(world.owned.get("a")).toEqual([]);

  now++;
  // The website plan also has the usual day of offline access. Included access ends sooner.
  const end = now + (remaining === "website" ? DAY : 120);
  if (remaining === "included") withBundle(end, [sub({ expiresAt: now, willRenew: false })]);
  if (remaining === "website") world.web = [sub({ store: "stripe", expiresAt: end, willRenew: false })];
  const former = world.open();
  await former.start();
  expect(former.get().memory.apple?.subscriptions).toEqual([]);
  expect(former.get().status).toBe(remaining === "none" ? "shut" : "open");
  // An older store notification must not undo the new answer.
  world.changed(old);
  expect(former.get().memory.apple?.subscriptions).toEqual([]);
  online = false;
  now = end - 1;
  await former.refresh();
  expect(former.get().status).toBe(remaining === "none" ? "shut" : "open");
  now = end;
  await former.refresh();
  expect(former.get().status).toBe("shut");
  expect(recipient.get().status).toBe("open");
});

test("two answers of one moment that don't agree are settled by asking the store", async () => {
  world.kept.token = "t";
  world.owned.set("a", [sub()]);
  await world.open().start();
  const old = world.cache!.answer;
  // Moved away by another phone within the same second.
  world.owned.set("a", []);
  world.cache = null;
  const former = world.open();
  await former.start();
  expect(former.get().status).toBe("shut");
  now += 5;
  const fresh = vi.spyOn(world.shop, "fresh");
  world.changed(old);
  world.changed(old);
  expect(former.get().status).toBe("shut");
  await vi.waitFor(() => expect(former.get().memory.apple?.at).toBe(now));
  expect(former.get().status).toBe("shut");
  expect(fresh).toHaveBeenCalledTimes(1);

  // A purchase that was approved in the same second as the last look is there when the store is asked.
  world.owned.set("a", [sub()]);
  world.changed({ at: now, subscriptions: [sub()] });
  await vi.waitFor(() => expect(former.get().status).toBe("open"));
  // The same answer again asks nobody.
  world.changed(former.get().memory.apple!);
  await former.refresh();
  expect(fresh).toHaveBeenCalledTimes(2);
});

test("someone who paid on the website gets in with a look that began with the store's conflicting answers", async () => {
  world.kept.token = "t";
  const pay = world.open();
  await pay.start();
  expect(pay.get().status).toBe("shut");
  world.web = [sub({ store: "stripe" })];
  world.changed({ at: now, subscriptions: [sub()] });
  await pay.refresh();
  expect(pay.get()).toMatchObject({ status: "open", memory: { account: { access: true }, apple: { subscriptions: [] } } });
});

test("with the store out of reach, a conflicting answer of the same moment changes nothing until the next look", async () => {
  const pay = world.open();
  await pay.start();
  await pay.buy("monthly");
  const fresh = vi.spyOn(world.shop, "fresh");
  online = false;
  world.changed({ at: now, subscriptions: [] });
  await vi.waitFor(() => expect(fresh).toHaveBeenCalledTimes(1));
  expect(pay.get().status).toBe("open");
  online = true;
  world.owned.set(null, []);
  world.cache = null;
  await vi.waitFor(async () => { await pay.refresh(); expect(pay.get().status).toBe("shut"); });
});

test("signing back in after a session expires rechecks a purchase restored elsewhere", async () => {
  world.kept.token = "t";
  world.owned.set("a", [sub()]);
  await world.open().start();
  now++;
  world.signedIn = false;
  world.owned.set("a", []);
  const former = world.open();
  await former.start();
  expect(former.get().memory.account).toBeNull();
  await former.signIn("apple");
  expect(former.get().memory.account?.id).toBe("a");
  expect(former.get().status).toBe("shut");
  expect(former.get().memory.apple?.subscriptions).toEqual([]);
});

test("an account missing a real Apple purchase cannot take it away while the store is offline", async () => {
  world.kept.token = "t";
  world.owned.set("a", [sub()]);
  await world.open().start();
  const read = world.server.account;
  world.server.account = async (token) => ({ ...(await read(token))!, access: false, subscriptions: [] });
  const fresh = vi.spyOn(world.shop, "fresh").mockRejectedValueOnce(new Error("offline"));
  now++;
  const pay = world.open();
  await pay.start();
  expect(pay.get().status).toBe("open");
  await pay.refresh();
  expect(fresh).toHaveBeenCalledTimes(2);
  expect(pay.get().status).toBe("open");
});

test("another account doesn't take the subscription of the one before, unless asked to", async () => {
  const pay = world.open();
  await pay.start();
  await pay.buy("monthly");
  await pay.signIn("apple");
  world.signedIn = false;
  now += DAY;
  await pay.refresh();
  world.who = "b";
  await pay.signIn("google");
  expect(world.owned.get("a")).toHaveLength(1);
  expect(pay.get()).toMatchObject({ status: "shut", said: expect.stringContaining("other account") });
  await pay.restore();
  expect(world.owned.get("b")).toHaveLength(1);
  expect(pay.get().status).toBe("open");
});

test("buying without signing in never goes to an account that was used here before", async () => {
  const pay = world.open();
  await pay.start();
  await pay.signIn("google");
  world.signedIn = false;
  now += 31 * DAY;
  const later = world.open();
  await later.start();
  await later.buy("monthly");
  expect(world.calls).toEqual(["buy monthly as null"]);
  expect(later.get()).toMatchObject({ status: "open", thanks: "offer" });
});

test("nothing is sold to someone who paid on the website a moment ago", async () => {
  const pay = world.open();
  await pay.start();
  await pay.signIn("google");
  world.web = [sub({ store: "stripe" })];
  await Promise.all([pay.refresh(), pay.buy("monthly")]);
  await pay.buy("monthly");
  expect(world.calls).not.toContainEqual(expect.stringContaining("buy"));
  expect(pay.get().status).toBe("open");
});

test("nothing is sold while the account can't be checked, or once its session is over", async () => {
  world.kept.token = "t";
  const { account } = world.server;
  world.server.account = async () => { throw new Error("down"); };
  const pay = world.open();
  await pay.start();
  await pay.buy("monthly");
  expect(pay.get()).toMatchObject({ status: "shut", said: expect.stringContaining("nothing was bought") });
  world.server.account = account;
  world.signedIn = false;
  await pay.buy("monthly");
  expect(pay.get().said).toContain("nothing was bought");
  expect(world.calls).not.toContainEqual(expect.stringContaining("buy"));
  // They were told, and chose to.
  await pay.buy("monthly");
  expect(world.calls.filter((c) => c !== "recheck")).toEqual(["buy monthly as null"]);
});

test("a keychain that can't be read never leaves the app stuck", async () => {
  world.keep.token = async () => { throw new Error("locked"); };
  const pay = world.open();
  await pay.start();
  expect(pay.get().status).toBe("shut");
  await pay.buy("monthly");
  expect(pay.get()).toMatchObject({ doing: null, status: "shut" });
  expect(world.calls).toEqual([]);
});

test("restoring with only a website subscription doesn't claim to have found one", async () => {
  world.web = [sub({ store: "stripe" })];
  const pay = world.open();
  await pay.start();
  await pay.signIn("google");
  await pay.restore();
  expect(pay.get()).toMatchObject({ status: "open", said: expect.stringContaining("website") });
});

test("deleting the account only counts once the server says so", async () => {
  const pay = world.open();
  await pay.start();
  await pay.buy("monthly");
  await pay.signIn("apple");
  online = false;
  await pay.remove();
  expect(world.kept.token).toBe("t");
  expect(pay.get().said).toContain("may not");
  online = true;
  await pay.remove();
  expect(world.kept.token).toBeNull();
  expect(pay.get()).toMatchObject({ status: "shut", said: expect.stringContaining("cancel it with Apple") });
});

test("a cancelled sign-in changes nothing", async () => {
  world.loginSays = "cancelled";
  const pay = world.open();
  await pay.start();
  await pay.signIn("google");
  expect(pay.get()).toMatchObject({ status: "shut", said: "Sign-in was cancelled.", memory: { account: null } });
});

test("two taps buy once", async () => {
  const pay = world.open();
  await pay.start();
  await Promise.all([pay.buy("monthly"), pay.buy("monthly")]);
  expect(world.calls).toEqual(["buy monthly as null"]);
});

test("plans that couldn't be read can be asked for again", async () => {
  const pay = world.open();
  online = false;
  await pay.loadOffers();
  expect(pay.get().offers).toBe("failed");
  online = true;
  await pay.loadOffers();
  expect(pay.get().offers).toHaveLength(1);
});

test("the server is asked with the session, and only a real answer counts", async () => {
  const asked: [string, RequestInit][] = [];
  let answer: [number, object] = [200, { signedIn: true, id: "a", access: true, subscriptions: [], identities: [] }];
  const server = makeServer("https://site.test", (async (url: string, init: RequestInit) => {
    asked.push([url, init]);
    return new Response(JSON.stringify(answer[1]), { status: answer[0] });
  }) as typeof fetch, () => now);
  expect(await server.account("t")).toMatchObject({ id: "a", access: true, at: now });
  expect(asked[0]).toMatchObject(["https://site.test/api/account", { method: "GET", headers: { authorization: "Bearer t", "x-pinpoints-ask": "all" } }]);
  answer = [200, { signedIn: false }];
  expect(await server.account("t")).toBeNull();
  answer = [401, { error: "expired" }];
  expect(await server.trade("apple", "c", "v")).toBeNull();
  // Not on the list of those who may sign in before the launch.
  answer = [403, { error: "not on the test list" }];
  expect(await server.trade("apple", "c", "v")).toBe(false);
  answer = [403, { error: "something else" }];
  await expect(server.trade("apple", "c", "v")).rejects.toThrow("403");
  await expect(server.signOut("t")).rejects.toThrow();
  // Switched off, or broken: neither may sign anyone out.
  for (const bad of [[404, {}], [503, {}], [200, {}]] as [number, object][]) {
    answer = bad;
    await expect(server.account("t")).rejects.toThrow();
  }
});

// Exercise the actual account reader and disk cache. Only the Worker response is synthetic.
function withBundle(until: number, subscriptions: Subscription[] = []) {
  world.kept.token = "t";
  const server = makeServer("", async () => {
    world.net();
    return Response.json({ id: world.who, access: world.who === "a", subscriptions, bundledUntil: world.who === "a" ? until : null });
  }, () => now);
  world.server.account = server.account;
}

test.each(access.filter(({ answer }) => answer.active))("offline restart and refresh respect $case", async ({ answer }) => {
  now = answer.checked_at;
  const until = answer.access_until!;
  withBundle(until);
  const pay = world.open();
  await pay.start();
  expect(pay.get().memory.account?.bundledUntil).toBe(until);
  online = false;
  now = until - 1;
  const offline = world.open();
  await offline.start();
  expect(offline.get().status).toBe("open");
  now = until;
  await offline.refresh();
  expect(offline.get().status).toBe("shut");
  now++;
  const restarted = world.open();
  await restarted.start();
  expect(restarted.get().status).toBe("shut");
  expect(world.calls).toEqual([]);
});

test("losing the bundle offline leaves an independent website plan until its own end", async () => {
  const until = now + 100;
  withBundle(until, [sub({ store: "stripe", willRenew: false, expiresAt: until + DAY })]);
  const pay = world.open();
  await pay.start();
  online = false;
  now = until;
  const offline = world.open();
  await offline.start();
  expect(offline.get().status).toBe("open");
  now += DAY;
  await offline.refresh();
  expect(offline.get().status).toBe("shut");
  expect(world.calls).toEqual([]);
});

test("signing out clears a live bundle before the next account and offline restart", async () => {
  withBundle(now + DAY);
  const pay = world.open();
  await pay.start();
  expect(pay.get().status).toBe("open");
  await pay.signOut();
  expect(pay.get().memory.account).toBeNull();
  world.who = "b";
  await pay.signIn("google");
  expect(pay.get().memory.account?.id).toBe("b");
  expect(pay.get().status).toBe("shut");
  online = false;
  const restarted = world.open();
  await restarted.start();
  expect(restarted.get().status).toBe("shut");
  expect(world.calls).toEqual(["sign out"]);
});

test("a new answer can revoke early and restore after a late renewal", async () => {
  withBundle(now + DAY);
  const pay = world.open();
  await pay.start();
  expect(pay.get().status).toBe("open");
  now += 3600;
  const account = world.server.account;
  world.server.account = async (token) => ({ ...(await account(token))!, access: false });
  await pay.refresh();
  expect(pay.get().status).toBe("shut");
  online = false;
  const offline = world.open();
  await offline.start();
  expect(offline.get().status).toBe("shut");
  online = true;
  now += DAY;
  withBundle(now + DAY);
  await offline.refresh();
  expect(offline.get().status).toBe("open");
  expect(world.calls).toEqual([]);
});

test("restoring keeps what Apple sold and what comes with Vacation Price Tracker apart, each with its own end", async () => {
  withBundle(now + 40 * DAY);
  const pay = world.open();
  await pay.start();
  await pay.restore();
  expect(pay.get()).toMatchObject({ status: "open", said: expect.stringContaining("Your Vacation Price Tracker plan is what opens Pinpoints here.") });
  world.owned.set("old", [sub({ plan: "yearly", expiresAt: now + 30 * DAY })]);
  await pay.restore();
  const { memory, said } = pay.get();
  expect(said).toBe("Your subscription is back.");
  // The plan that was really restored, and nothing of the other one is lost.
  expect(memory.apple!.subscriptions).toMatchObject([{ plan: "yearly", expiresAt: now + 30 * DAY }]);
  expect(memory.account!.bundledUntil).toBe(now + 40 * DAY);
  // No answer changes neither.
  online = false;
  await pay.restore();
  expect(pay.get()).toMatchObject({ status: "open", memory: { apple: memory.apple, account: { bundledUntil: memory.account!.bundledUntil } } });
});

test("nothing is bought from Apple while a payment on the website is on its way, or when nobody can say", async () => {
  world.kept.token = "t";
  const pay = makePay({ shop: world.shop, server: world.server, login: async () => "cancelled", keep: world.keep, now: () => now, wait: (ms) => new Promise((done) => { if (ms === LATER_MS) done(); }) });
  await pay.start();
  world.website = ["pending"];
  await pay.buy("monthly");
  expect(pay.get()).toMatchObject({ status: "shut", said: expect.stringContaining("still on its way, so nothing was bought") });
  // Asked a moment ago, so it asks once more.
  world.website = ["later", "pending"];
  await pay.buy("monthly");
  expect(pay.get().said).toContain("still on its way");
  world.website = ["later", "later"];
  await pay.buy("monthly");
  expect(pay.get().said).toContain("nothing was bought");
  expect(world.calls).toEqual(Array(5).fill("recheck"));
  // An older server says nothing about a payment that is on its way.
  world.website = ["unknown"];
  await pay.buy("monthly");
  expect(pay.get()).toMatchObject({ status: "shut", said: expect.stringContaining("nothing was bought") });
  world.website = ["later", null];
  await pay.buy("monthly");
  expect(pay.get().status).toBe("open");
});
