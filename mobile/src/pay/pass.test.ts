import { describe, expect, test } from "vitest";
import type { Subscription } from "../../../web/src/account/words.ts";
import { accountOpen, appleOpen, applePurchases, isOpen, NOTHING, openUntil, readMemory, type RevenueCatSubscription, subscriptionsOf } from "./pass.ts";

const DAY = 86_400;
const NOW = 1_800_000_000;
const sub = (over: Partial<Subscription> = {}): Subscription => ({ store: "app_store", plan: "monthly", trial: false, expiresAt: NOW + 10 * DAY, graceUntil: null, willRenew: true, paymentProblem: false, ...over });
const account = (over = {}) => ({ at: NOW, id: "a", identities: [], access: true, free: false, subscriptions: [], ...over });

describe("until when a subscription opens the app", () => {
  test("one that renews gets a day for the news to arrive, and longer for a phone that couldn't ask", () => {
    const end = NOW + 10 * DAY;
    expect(openUntil(sub(), end + 60)).toBe(end + DAY);
    expect(openUntil(sub(), NOW)).toBe(end + 16 * DAY);
  });
  test("a cancelled one ends on its day", () => expect(openUntil(sub({ willRenew: false }), NOW)).toBe(NOW + 10 * DAY));
  test("a failed payment has until Apple's grace ends, and nothing more", () => {
    expect(openUntil(sub({ expiresAt: NOW - DAY, graceUntil: NOW + 5 * DAY, paymentProblem: true }), NOW)).toBe(NOW + 5 * DAY);
    expect(openUntil(sub({ expiresAt: NOW - DAY, paymentProblem: true }), NOW)).toBe(NOW - DAY);
  });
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
});

test("either store opens it", () => {
  expect(isOpen(NOTHING, NOW)).toBe(false);
  expect(isOpen({ ...NOTHING, apple: { at: NOW, subscriptions: [sub()] } }, NOW)).toBe(true);
  expect(isOpen({ ...NOTHING, account: account() }, NOW)).toBe(true);
});

const date = (at: number) => new Date(at * 1000).toISOString();
const rc = (over: Partial<RevenueCatSubscription> = {}): RevenueCatSubscription => ({
  store: "APP_STORE", productIdentifier: "pinpoints_monthly", expiresDate: date(NOW + DAY), gracePeriodExpiresDate: null, refundedAt: null, billingIssuesDetectedAt: null, periodType: "NORMAL", willRenew: true, ...over,
});

describe("what RevenueCat says", () => {
  test("only Apple's count here: a website purchase that was withdrawn must not open the app", () => {
    expect(applePurchases([rc({ store: "STRIPE" })], NOW).subscriptions).toEqual([]);
  });
  test("a trial", () => expect(applePurchases([rc({ periodType: "TRIAL" })], NOW)).toEqual({ at: NOW, subscriptions: [sub({ trial: true, expiresAt: NOW + DAY })] }));
  test("a refund ends it at once", () => {
    const answer = applePurchases([rc({ refundedAt: date(NOW - 60), gracePeriodExpiresDate: date(NOW + 9 * DAY) })], NOW);
    expect(appleOpen({ ...NOTHING, apple: answer }, NOW)).toBe(false);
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
  for (const bad of [null, "", "{", "null", "3", '{"apple":{}}', '{"account":{"at":1}}']) expect(readMemory(bad)).toEqual(NOTHING);
});
