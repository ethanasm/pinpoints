// What the account page says about money and dates. Every price here came from Stripe through our
// server, so the page and the checkout can't disagree.

export type Plan = "monthly" | "yearly";
export type Provider = "google" | "apple";

export interface Prices {
  /** As Stripe writes it, such as "usd". */
  currency: string;
  taxIncluded: boolean;
  /** In hundredths. */
  monthly: number;
  yearly: number;
}

export interface Subscription {
  store: "app_store" | "stripe";
  plan: Plan | null;
  trial: boolean;
  expiresAt: number;
  willRenew: boolean;
  /** With `willRenew`, the store is still trying to take the payment. */
  paymentProblem: boolean;
}

export const TRIAL_DAYS = 14;
export const DAY = 86_400;
const EVERY: Record<Plan, string> = { monthly: "month", yearly: "year" };

export const day = (unix: number) => new Date(unix * 1000).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
/**
 * `amount` is in hundredths, as Stripe counts every currency we charge. Forints and crowns are written
 * without them when there are none.
 */
export const money = (amount: number, currency: string) => new Intl.NumberFormat("en-US", {
  style: "currency", currency, ...(amount % 100 === 0 && !["usd", "eur", "gbp"].includes(currency.toLowerCase()) && { minimumFractionDigits: 0, maximumFractionDigits: 0 }),
}).format(amount / 100);
export const priceOf = (prices: Prices, plan: Plan) => `${money(prices[plan], prices.currency)} a ${EVERY[plan]}`;

/** The law in the EU and UK wants the button itself to say that it leads to paying. */
export const buttonText = (prices: Prices, plan: Plan, trial: boolean) => `${trial ? "Start free trial, then" : "Subscribe and pay"} ${priceOf(prices, plan)}`;

/** What someone agrees to by pressing the button. It stands right above it. */
export function terms(prices: Prices, plan: Plan, trial: boolean, now: number): string[] {
  const amount = money(prices[plan], prices.currency);
  const tax = prices.taxIncluded ? "VAT included" : "plus tax where it applies";
  const end = day(now + TRIAL_DAYS * DAY);
  const lines = trial
    ? [`Free until ${end}. Your first payment of ${amount}, ${tax}, is on that day. It renews every ${EVERY[plan]} until you cancel.`, `Cancel any time here, under Manage subscription. If you cancel before ${end}, you pay nothing.`]
    : [`You pay ${amount} today, ${tax}. It renews every ${EVERY[plan]} until you cancel.`, "Cancel any time here, under Manage subscription. You keep Pinpoints until the time you paid for ends."];
  if (prices.taxIncluded) {
    // UK guidance wants what a longer plan comes to a month.
    if (plan === "yearly") lines.push(`The yearly price comes to about ${money(Math.round(prices.yearly / 12), prices.currency)} a month, paid once a year.`);
    lines.push(
      `You can also withdraw from the contract here within ${TRIAL_DAYS} days of subscribing, of the first payment and of each yearly renewal. It ends at once and you get that payment back in full.`,
      plan === "yearly"
        ? `You'll get ${trial ? "two emails to remind you before the trial ends, the first about 10 days ahead, and two" : "two emails to remind you"} before each yearly renewal, the first about 35 days ahead.`
        : `You'll get an email ${trial ? "before the trial ends and " : ""}about every six months, to remind you that it renews.`,
    );
  }
  lines.push("Link, a Stripe company, takes the payment. Your statement will show LINK.COM.");
  return lines;
}

/** Whether one still opens Pinpoints. An ended one stays in the list for a while. */
export const runs = (s: Subscription, now: number) => s.expiresAt + (s.willRenew && !s.paymentProblem ? DAY : 0) > now;

/** Where a subscription stands. The iPhone app says "the website" where the site says "this". */
export function standing(s: Subscription, now: number, site = "this website"): string {
  const plan = s.plan === "yearly" ? "Yearly plan" : s.plan === "monthly" ? "Monthly plan" : "Subscription";
  const from = `${plan}, paid ${s.store === "app_store" ? "through Apple" : `on ${site}`}.`;
  const until = s.expiresAt;
  if (s.paymentProblem) return `${from} The last payment didn't go through.${until > now ? ` Fix it by ${day(until)} to keep access.` : s.willRenew ? " Pinpoints opens again as soon as it does." : ` It ended on ${day(until)}.`}`;
  // The server keeps them in for a day while the store takes the next payment.
  if (until <= now && s.willRenew && now - until < DAY) return `${from} Renewing now.`;
  if (until <= now) return `${from} It ended on ${day(until)}.`;
  if (!s.willRenew) return `${from} Cancelled. You can use Pinpoints until ${day(until)}.`;
  return s.trial ? `${from} Your free trial ends on ${day(until)}, and your first payment is on that day.` : `${from} Renews on ${day(until)}.`;
}

/** Access that comes with a plan at Vacation Price Tracker. `until` is when it ends unless that plan renews. */
export const included = (until: number) => `It opens Pinpoints until ${day(until)}, and longer if that plan renews.`;
/** Said beside a subscription of their own that renews too. */
export const TWICE = "You have a Pinpoints subscription as well. Check both renewals, so that you don't pay twice.";
export const VPT = "https://vacation-price-tracker.ethanasm.me/";

/** The one that was bought on this website and is paid for or in its trial. */
export const boughtHere = (subscriptions: Subscription[], now: number) => subscriptions.find((s) => s.store === "stripe" && s.willRenew && !s.paymentProblem && s.expiresAt > now);

/** What is said right after subscribing. */
export const thanks = (s: Subscription): string[] => [
  s.trial ? `Your free trial has started. Your first payment is on ${day(s.expiresAt)}, unless you cancel before then.` : `Your subscription is running and renews on ${day(s.expiresAt)}.`,
  "One subscription opens Pinpoints on this website and in the iPhone app. You can see or cancel it any time under Account.",
];

export const SIGN_IN_RESULT: Record<string, string> = {
  cancelled: "Sign-in was cancelled.",
  expired: "That sign-in took too long. Please try again.",
  failed: "Sign-in didn't work. Please try again.",
};

/** Leaves only what the map's address needs. */
export function mapAddress(search: string): string {
  const params = new URLSearchParams(search);
  for (const name of ["signin", "subscribe"]) params.delete(name);
  return params.size ? `/?${params}` : "/";
}
