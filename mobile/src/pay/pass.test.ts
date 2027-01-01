import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import type { Subscription } from "../../../web/src/account/words.ts";
import { accountOpen, appleOpen, applePurchases, isOpen, NOTHING, openUntil, readMemory, retrying, type RevenueCatSubscription, shutsAt, subscriptionsOf } from "./pass.ts";
import { makeServer } from "./server.ts";

const DAY = 86_400;
const NOW = 1_800_000_000;
const sub = (over: Partial<Subscription> = {}): Subscription => ({ store: "app_store", plan: "monthly", trial: false, expiresAt: NOW + 10 * DAY, willRenew: true, paymentProblem: false, ...over });
const account = (over = {}) => ({ at: NOW, id: "a", identities: [], access: true, free: false, subscriptions: [], ...over });

describe("until when a subscription opens the app", () => {
  test("one that renews gets a day for the news to arrive", () => expect(openUntil(sub())).toBe(NOW + 11 * DAY));
  test("a cancelled one ends on its day", () => expect(openUntil(sub({ willRenew: false }))).toBe(NOW + 10 * DAY));
  test("a failed payment leaves the days already paid for, and nothing more", () => {
    expect(openUntil(sub({ paymentProblem: true }))).toBe(NOW + 10 * DAY);
    expect(openUntil(sub({ expiresAt: NOW - DAY, paymentProblem: true }))).toBe(NOW - DAY);
  });
});

test("when an open app shuts is the first moment that nothing opens it", () => {
  const apple = { at: NOW, subscriptions: [sub({ willRenew: false })] };
  const at = (over: object, apples: typeof apple | null = null) => shutsAt({ apple: apples, account: account(over) }, NOW);
  expect(shutsAt(NOTHING, NOW)).toBeNull();
  expect(shutsAt({ apple, account: null }, NOW)).toBe(NOW + 10 * DAY);
  expect(at({})).toBe(NOW + DAY);
  expect(at({ bundledUntil: NOW + 60 })).toBe(NOW + 60);
  expect(at({ bundledUntil: NOW + 60 }, apple)).toBe(NOW + 10 * DAY);
  expect(at({ bundledUntil: NOW + 20 * DAY }, apple)).toBe(NOW + 20 * DAY);
  expect(at({ subscriptions: [sub({ store: "stripe" })], bundledUntil: 0 })).toBe(NOW + 11 * DAY);
  expect(at({ free: true }, apple)).toBeNull();
  expect(at({ access: false, bundledUntil: NOW + 20 * DAY }, apple)).toBe(NOW + 10 * DAY);
});

test("the server's no holds, whatever it lists", () => {
  expect(accountOpen({ ...NOTHING, account: account({ access: false, subscriptions: [sub()] }) }, NOW)).toBe(false);
});

test("the server's yes holds for a day, then by what was bought, and always for a free account", () => {
  const web = sub({ store: "stripe", willRenew: false, expiresAt: NOW + 5 * DAY });
  expect(accountOpen({ ...NOTHING, account: account() }, NOW + DAY - 1)).toBe(true);
  expect(accountOpen({ ...NOTHING, account: account() }, NOW + DAY + 1)).toBe(false);
  expect(accountOpen({ ...NOTHING, account: account({ subscriptions: [web] }) }, NOW + 4 * DAY)).toBe(true);
  expect(accountOpen({ ...NOTHING, account: account({ subscriptions: [web] }) }, NOW + 6 * DAY)).toBe(false);
  expect(accountOpen({ ...NOTHING, account: account({ free: true }) }, NOW + 900 * DAY)).toBe(true);
  // A payment that failed before the end: the day doesn't stretch what was paid for.
  const failed = account({ subscriptions: [sub({ store: "stripe", expiresAt: NOW + 60, paymentProblem: true })] });
  expect(accountOpen({ ...NOTHING, account: failed }, NOW)).toBe(true);
  expect(accountOpen({ ...NOTHING, account: failed }, NOW + 61)).toBe(false);
});

test("either store opens it", () => {
  expect(isOpen(NOTHING, NOW)).toBe(false);
  expect(isOpen({ ...NOTHING, apple: { at: NOW, subscriptions: [sub()] } }, NOW)).toBe(true);
  expect(isOpen({ ...NOTHING, account: account() }, NOW)).toBe(true);
});

const date = (at: number) => new Date(at * 1000).toISOString();
const rc = (over: Partial<RevenueCatSubscription> = {}): RevenueCatSubscription => ({
  store: "APP_STORE", productIdentifier: "pinpoints_monthly", expiresDate: date(NOW + DAY), refundedAt: null, billingIssuesDetectedAt: null, unsubscribeDetectedAt: null, periodType: "NORMAL", ...over,
});

describe("what RevenueCat says", () => {
  test("only Apple's count here: a website purchase that was withdrawn must not open the app", () => {
    expect(applePurchases([rc({ store: "STRIPE" })], NOW).subscriptions).toEqual([]);
  });
  test("a trial", () => expect(applePurchases([rc({ periodType: "TRIAL" })], NOW)).toEqual({ at: NOW, subscriptions: [sub({ trial: true, expiresAt: NOW + DAY })] }));
  test("a refund ends it at once", () => {
    const answer = applePurchases([rc({ refundedAt: date(NOW - 60) })], NOW);
    expect(appleOpen({ ...NOTHING, apple: answer }, NOW)).toBe(false);
  });
  test("a failed payment is still tried by Apple, until someone cancels or two months pass", () => {
    const memory = (over: Partial<RevenueCatSubscription>) => ({ ...NOTHING, apple: applePurchases([rc({ expiresDate: date(NOW - DAY), billingIssuesDetectedAt: date(NOW - DAY), ...over })], NOW) });
    expect(appleOpen(memory({}), NOW)).toBe(false);
    expect(retrying(memory({}), NOW)).toHaveLength(1);
    expect(retrying(memory({}), NOW + 60 * DAY)).toEqual([]);
    expect(retrying(memory({ unsubscribeDetectedAt: date(NOW) }), NOW)).toEqual([]);
    expect(retrying(memory({ refundedAt: date(NOW) }), NOW)).toEqual([]);
  });
  test("after a change of plan, the one that runs longest is shown", () => {
    const answer = applePurchases([rc(), rc({ productIdentifier: "pinpoints_yearly", expiresDate: date(NOW + 300 * DAY) })], NOW);
    expect(answer.subscriptions.map((s) => s.plan)).toEqual(["yearly"]);
  });
});

test("the account screen shows one subscription from each store", () => {
  const web = sub({ store: "stripe" });
  const both = { apple: { at: NOW, subscriptions: [sub()] }, account: account({ subscriptions: [sub(), web] }) };
  expect(subscriptionsOf(both)).toEqual([sub(), web]);
  // Bought on another phone: only the server knows.
  expect(subscriptionsOf({ ...both, apple: { at: NOW, subscriptions: [] } })).toEqual([sub(), web]);
  expect(subscriptionsOf(NOTHING)).toEqual([]);
});

test("what was kept is read back, and damage counts as nothing", () => {
  const memory = { apple: { at: NOW, subscriptions: [sub()] }, account: null };
  expect(readMemory(JSON.stringify(memory))).toEqual(memory);
  for (const bad of [null, "", "{", "null", "3", '{"apple":{}}', '{"account":{"at":1}}', '{"unpaid":3}']) expect(readMemory(bad)).toEqual(NOTHING);
});

// `bundledUntil` is what our server will pass on (web/e2e/atlas/contract.json). VPT has already added its day for a late
// renewal, so none is added here.
const { access } = JSON.parse(readFileSync(new URL("../../../web/e2e/atlas/contract.json", import.meta.url), "utf8")) as { access: { case: string; answer: { active: boolean; access_until: number | null; checked_at: number }; open: [at: number, open: boolean][] }[] };
describe("access that comes with Vacation Price Tracker", () => {
  const opens = ({ answer, open }: (typeof access)[number]) => open.map(([at]) => [at, accountOpen({ ...NOTHING, account: account({ at: answer.checked_at, access: answer.active, bundledUntil: answer.access_until }) }, at)]);
  test("none opens nothing", () => expect(opens(access[0]!)).toEqual(access[0]!.open));
  test.each(access.slice(1))("$case", (one) => expect(opens(one)).toEqual(one.open));
  test("its end leaves what someone pays for here as it was", () => {
    const until = NOW + 100;
    const open = (over: object, at: number) => accountOpen({ ...NOTHING, account: account({ bundledUntil: until, ...over }) }, at);
    const own = sub({ store: "stripe", willRenew: false });
    expect([open({ subscriptions: [own] }, until), open({ subscriptions: [own] }, own.expiresAt)]).toEqual([true, false]);
    expect(open({ free: true }, until)).toBe(true);
    // A payment that failed here doesn't end it early, and one that ran out here doesn't make it longer.
    const failed = sub({ store: "stripe", expiresAt: NOW - DAY, paymentProblem: true });
    expect([open({ subscriptions: [failed] }, until - 1), open({ subscriptions: [failed] }, until)]).toEqual([true, false]);
    expect(isOpen({ apple: { at: NOW, subscriptions: [sub()] }, account: account({ bundledUntil: until }) }, until)).toBe(true);
    expect(open({ access: false }, NOW)).toBe(false);
  });
  test("its end is read from our server's answer, and only when it is a time", async () => {
    const read = (bundledUntil?: unknown) => makeServer("", async () => Response.json({ id: "a", access: true, subscriptions: [], bundledUntil }), () => NOW).account("t");
    expect(await read(NOW + 9)).toMatchObject({ bundledUntil: NOW + 9 });
    for (const none of [undefined, null]) expect(await read(none)).not.toHaveProperty("bundledUntil");
  });
  test("an end that makes no sense opens nothing, and takes nothing that was paid for here", async () => {
    for (const bad of ["soon", String(NOW + 100), (NOW + 100) * 1000, NOW + 0.5, -1, 0, {}, true]) {
      const read = (own: object[] = []) => makeServer("", async () => Response.json({ id: "a", access: true, subscriptions: own, bundledUntil: bad }), () => NOW).account("t");
      const answer = await read();
      expect(answer, String(bad)).toMatchObject({ bundledUntil: 0 });
      // Kept on the phone and read back too, and as an older app may have kept it.
      for (const kept of [answer, { ...answer, bundledUntil: bad }]) expect(isOpen(readMemory(JSON.stringify({ apple: null, account: kept })), NOW), String(bad)).toBe(false);
      expect(accountOpen({ ...NOTHING, account: await read([sub({ store: "stripe" })]) }, NOW)).toBe(true);
    }
    // Without one, an answer still holds for a day.
    expect(accountOpen({ ...NOTHING, account: account({}) }, NOW + 1)).toBe(true);
  });
});
