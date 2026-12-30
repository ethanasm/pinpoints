import { expect, test } from "vitest";
import { signedIn, urlSafe } from "./code.ts";
import { buttonText, started, terms, trialDays } from "./words.ts";

test("the button always says what it costs", () => {
  expect(buttonText({ plan: "monthly", price: "2,49 €", trialDays: 14 })).toBe("Start free trial, then 2,49 € a month");
  expect(buttonText({ plan: "yearly", price: "$9", trialDays: null })).toBe("Subscribe and pay $9 a year");
});

test("the terms say when paying starts, that it renews and how to stop", () => {
  expect(terms({ plan: "monthly", price: "$2", trialDays: 14 }).join(" ")).toBe("Free for 14 days, then $2 a month. It renews every month until you cancel. Cancel in your Apple Account's subscriptions at least 24 hours before the trial ends and you pay nothing.");
  expect(terms({ plan: "yearly", price: "$9", trialDays: null })[0]).toBe("You pay $9 today. It renews every year until you cancel.");
});

test("a trial is only promised to someone who gets one", () => {
  const two = { price: 0, periodUnit: "WEEK", periodNumberOfUnits: 2, cycles: 1 };
  expect(trialDays(two, true)).toBe(14);
  expect(trialDays({ ...two, periodUnit: "DAY", periodNumberOfUnits: 3 }, true)).toBe(3);
  expect(trialDays(two, false)).toBeNull();
  expect(trialDays({ ...two, price: 1 }, true)).toBeNull();
  expect(trialDays(null, true)).toBeNull();
});

test("Google's sign-in is read from our own page only", () => {
  const page = "https://pinpoints.ethanasm.me/signed-in";
  expect(signedIn(`${page}?code=a.b-c_d`, page)).toEqual({ code: "a.b-c_d" });
  expect(signedIn(`${page}?error=cancelled`, page)).toEqual({ error: "cancelled" });
  expect(signedIn(`${page}?error=not-open`, page)).toEqual({ error: "not-open" });
  expect(signedIn(`${page}?error=nonsense`, page)).toEqual({ error: "failed" });
  expect(signedIn(page, page)).toEqual({ error: "failed" });
  expect(signedIn("https://example.com/signed-in?code=x", page)).toEqual({ error: "failed" });
});

test("base64 for an address", () => expect(urlSafe("a+b/c==")).toBe("a-b_c"));

test("the thanks say when the first charge is, or when it renews", () => {
  const s = { store: "app_store", plan: "yearly", trial: true, expiresAt: Date.UTC(2027, 0, 13, 20) / 1000, willRenew: true, paymentProblem: false } as const;
  expect(started(s)).toBe("Your free trial has started. It ends on January 13, 2027, and then the first charge is made. To pay nothing, cancel at least 24 hours before.");
  expect(started({ ...s, trial: false })).toBe("Your subscription is running and renews on January 13, 2027.");
});
