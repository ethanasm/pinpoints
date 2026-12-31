// What the app says about price and time. The prices come from the App Store, already written out in
// the person's own currency.
import { day, type Plan, type Subscription } from "../../../web/src/account/words.ts";

export interface Offer {
  plan: Plan;
  price: string;
  /** The free trial's length, or null when Apple won't give this person one, or can't say. */
  trialDays: number | null;
}

const EVERY: Record<Plan, string> = { monthly: "month", yearly: "year" };
export const NAMES: Record<Plan, string> = { monthly: "Monthly", yearly: "Yearly" };

export const priceOf = (o: Offer) => `${o.price} a ${EVERY[o.plan]}`;

/** The law in the EU and UK wants the button itself to say that it leads to paying. */
export const buttonText = (o: Offer) => `${o.trialDays ? "Start free trial, then" : "Subscribe and pay"} ${priceOf(o)}`;

/** Stands right above the button. */
export function terms(o: Offer): string[] {
  const renews = `It renews every ${EVERY[o.plan]} until you cancel.`;
  const how = "Cancel in your Apple Account's subscriptions at least a day before";
  return o.trialDays
    ? [`Free for ${o.trialDays} days, then ${priceOf(o)}. ${renews}`, `${how} the trial ends and you pay nothing.`]
    : [`You pay ${o.price} today. ${renews}`, `${how} it renews. You keep Pinpoints until the time you paid for ends.`];
}

/** Said once, right after subscribing. */
export const THANKS = "Thank you for subscribing";
export const started = (s: Subscription) =>
  s.trial ? `Your free trial has started. It ends on ${day(s.expiresAt)}, and then the first charge is made. To pay nothing, cancel at least a day before.` : `Your subscription is running and renews on ${day(s.expiresAt)}.`;

const DAYS: Record<string, number> = { DAY: 1, WEEK: 7, MONTH: 30, YEAR: 365 };

/** How long a trial is, from what the App Store says about a plan's first period. Null when it isn't free. */
export function trialDays(intro: { price: number; periodUnit: string; periodNumberOfUnits: number; cycles: number } | null, eligible: boolean): number | null {
  if (!intro || !eligible || intro.price > 0) return null;
  return (DAYS[intro.periodUnit] ?? 0) * intro.periodNumberOfUnits * Math.max(1, intro.cycles) || null;
}
