import { describe, expect, it, test } from "vitest";
import { boughtHere, money, runs, buttonText, mapAddress, type Prices, standing, type Subscription, terms, thanks, day } from "./words.ts";

const usd: Prices = { currency: "usd", taxIncluded: false, monthly: 199, yearly: 1999 };
const eur: Prices = { currency: "eur", taxIncluded: true, monthly: 249, yearly: 2299 };
const NOW = Date.UTC(2027, 0, 15, 12) / 1000;
const DAY = 86_400;
const sub = (over: Partial<Subscription> = {}): Subscription => ({ store: "stripe", plan: "monthly", trial: false, expiresAt: NOW + 10 * DAY, willRenew: true, paymentProblem: false, ...over });

test("the button says that it leads to paying, and how much", () => {
  expect(buttonText(usd, "monthly", true)).toBe("Start free trial, then $1.99 a month");
  expect(buttonText(eur, "yearly", false)).toBe("Subscribe and pay €22.99 a year");
});

test("the terms give the date and amount of the first payment, and tax the way each place does", () => {
  const us = terms(usd, "monthly", true, NOW).join(" ");
  expect(us).toContain("Free until January 29, 2027. Your first payment of $1.99, plus tax where it applies, is on that day. It renews every month until you cancel.");
  expect(us).not.toMatch(/VAT|withdraw/);
  const eu = terms(eur, "yearly", false, NOW).join(" ");
  expect(eu).toContain("You pay €22.99 today, VAT included. It renews every year until you cancel.");
  expect(eu).toContain("The yearly price comes to about €1.92 a month, paid once a year.");
  expect(eu).toContain("withdraw from the contract here within 14 days");
  expect(eu).toContain("two emails to remind you before each yearly renewal, the first about 35 days ahead");
  expect(eu).not.toContain("trial");
  expect(terms(eur, "yearly", true, NOW).join(" ")).toContain("two emails to remind you before the trial ends, the first about 10 days ahead, and two before each yearly renewal, the first about 35 days ahead");
});

test("a subscription says where it stands", () => {
  expect(standing(sub(), NOW)).toBe("Monthly plan, paid on this website. Renews on January 25, 2027.");
  expect(standing(sub({ store: "stripe" }), NOW, "the website")).toContain("paid on the website.");
  expect(standing(sub({ trial: true, plan: "yearly", store: "app_store" }), NOW)).toBe("Yearly plan, paid through Apple. Your free trial ends on January 25, 2027, and your first payment is on that day.");
  expect(standing(sub({ willRenew: false }), NOW)).toContain("Cancelled. You can use Pinpoints until January 25");
  expect(standing(sub({ paymentProblem: true }), NOW)).toContain("Fix it by January 25, 2027");
  expect(standing(sub({ paymentProblem: true, expiresAt: NOW - 60 }), NOW)).toBe("Monthly plan, paid on this website. The last payment didn't go through. Pinpoints opens again as soon as it does.");
  expect(standing(sub({ paymentProblem: true, expiresAt: NOW - 60, willRenew: false }), NOW)).toContain("It ended on January 15");
  expect(standing(sub({ expiresAt: NOW - 60 }), NOW)).toContain("Renewing now");
  expect(standing(sub({ expiresAt: NOW - 2 * DAY }), NOW)).toContain("It ended on January 13");
});

test("the way back to the map keeps the place", () => {
  expect(mapAddress("?in=maui-us-hi&signin=new")).toBe("/?in=maui-us-hi");
  expect(mapAddress("?subscribe=done")).toBe("/");
});

test("one that ended doesn't count as a second subscription", () => {
  expect(runs(sub(), NOW)).toBe(true);
  expect(runs(sub({ expiresAt: NOW - 60 }), NOW)).toBe(true);
  expect(runs(sub({ expiresAt: NOW - 60, willRenew: false }), NOW)).toBe(false);
  expect(runs(sub({ expiresAt: NOW - 60, paymentProblem: true }), NOW)).toBe(false);
});

describe("thanks", () => {
  const s: Subscription = { store: "stripe", plan: "monthly", trial: true, expiresAt: 1_800_000_000, willRenew: true, paymentProblem: false };
  it("is only for a running subscription from this website", () => {
    expect(boughtHere([{ ...s, store: "app_store" }, s], 1_700_000_000)).toBe(s);
    for (const not of [{ store: "app_store" }, { willRenew: false }, { paymentProblem: true }, { expiresAt: 1 }] as const) expect(boughtHere([{ ...s, ...not }], 1_700_000_000)).toBeUndefined();
  });
  it("gives the day of the next payment", () => {
    expect(thanks(s)[0]).toBe(`Your free trial has started. Your first payment is on ${day(s.expiresAt)}, unless you cancel before then.`);
    expect(thanks({ ...s, trial: false })[0]).toBe(`Your subscription is running and renews on ${day(s.expiresAt)}.`);
  });
});

test("money without cents is written without them, where that is the custom", () => {
  const written = (amount: number, currency: string) => money(amount, currency).replace(/\s/g, " ");
  expect([[99900, "huf"], [899000, "huf"], [4900, "czk"], [1900, "dkk"], [999, "pln"], [2900, "sek"], [200, "usd"], [2299, "eur"]].map(([a, c]) => written(a as number, c as string)))
    .toEqual(["HUF 999", "HUF 8,990", "CZK 49", "DKK 19", "PLN 9.99", "SEK 29", "$2.00", "€22.99"]);
});
