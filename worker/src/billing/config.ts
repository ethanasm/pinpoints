// What payment needs, on top of accounts. The names are the same in all four of the owner's apps.
import type { AccountsConfig, AccountsEnv } from "../accounts/config.ts";
import type { MailConfig } from "./mail.ts";

/** The product ids, the same in Stripe and in App Store Connect. A new price is a new product. */
export const PRODUCTS = { monthly: "pinpoints_monthly", yearly: "pinpoints_yearly" } as const;
export type Plan = keyof typeof PRODUCTS;
export const isOurProduct = (id: string) => (Object.values(PRODUCTS) as string[]).includes(id);

/** This app's name in Stripe's metadata. One Stripe account sells four apps. */
export const APP = "pinpoints";
export const TRIAL_DAYS = 14;
/** How long someone in the EU or UK can end the contract and get the last payment back. */
export const WITHDRAWAL_DAYS = 14;

/**
 * UK law wants two reminders before a payment for a whole year, the first one after a trial too. Link
 * sends the later one: before a trial ends, and 15 days before the subscription has lasted 12 months. If that
 * counts from the start of the trial, it is about 29 days before the renewal, and ours still comes first.
 * Link promises nothing for later years, so by January 2029 the later one has to be ours too, unless
 * Stripe says otherwise. "Upcoming renewals" stays off: it is one switch for all four apps.
 */
export const REMIND_DAYS = 35;
export const REMIND_TRIAL_DAYS = 10;

export interface BillingEnv extends AccountsEnv {
  /**
   * A restricted key for this app: rk_test_… or rk_live_…, matching BILLING_MODE. It can write
   * Checkout Sessions, Customers, Customer portal and Subscriptions, and read Products, Prices, Invoices,
   * Payment Intents and Charges. Without the last three a refund doesn't end access. Withdrawing needs Charges
   * to be written too, as that covers refunds.
   */
  STRIPE_SECRET_KEY?: string;
  /**
   * This server's own address, such as https://pinpoints.ethanasm.me, for coming back from Stripe
   * and to tell its checkouts from another server's. Servers with their own databases can share a
   * Stripe sandbox only if each has its own, or they would cancel each other's purchases: on a
   * developer's machine, use a name such as http://anna.localhost:8787. It can't be read from the
   * request, because `wrangler dev` gives every machine the public site's address there.
   */
  BILLING_SERVER?: string;
  /**
   * Of an endpoint at /api/billing/webhooks/stripe that gets customer.subscription.created, .updated and .deleted,
   * invoice.paid and charge.refunded. Never checkout.session.completed, which makes the buyer wait for us, or
   * invoice.created, which holds up the renewals of all four apps when one of them is down.
   */
  STRIPE_WEBHOOK_SECRET?: string;
  /** The customer portal's settings for this app (bpc_…). The hourly run keeps two of them as `keepPortal` says, and the rest are set in Stripe. */
  STRIPE_PORTAL_CONFIGURATION?: string;
  REVENUECAT_SECRET_KEY?: string;
  REVENUECAT_STRIPE_PUBLIC_KEY?: string;
  REVENUECAT_WEBHOOK_AUTH?: string;
  REVENUECAT_WEBHOOK_SIGNING_SECRET?: string;
  /**
   * "on" to sell in the EU and UK too, with withdrawal and the emails that the law wants there. Off at launch: it
   * needs representatives there, an address to show, RESEND_API_KEY and a Stripe key that can write Charges.
   */
  SELL_IN_EUROPE?: string;
  /** For the emails that the law in the EU and UK asks for. It can only send. */
  RESEND_API_KEY?: string;
  /**
   * "on" asks Vacation Price Tracker whose plan there includes Pro here, once both secrets below are set. Only the maintainer
   * decides that, and both privacy policies have to cover it first. Anything else stops asking, and what was given
   * stays until its own end for as long as the secrets are there.
   */
  INCLUDED_PRO?: string;
  /** Shared with Vacation Price Tracker, under the same names there: what each server shows the other, and the key for hashing addresses. At least 32 characters each. */
  PINPOINTS_TOKEN?: string;
  PINPOINTS_EMAIL_SECRET?: string;
  /** Another address for that server, to try the two together on a developer's own machine. */
  VPT_SERVER?: string;
}

export interface IncludedConfig {
  asks: boolean;
  token: string;
  secret: string;
  /** An origin, with no slash at the end. */
  server: string;
}

export interface RevenueCatConfig {
  secretKey: string;
  webhookAuth: string;
  webhookSecret: string;
}

export interface StripeConfig {
  secretKey: string;
  webhookSecret: string;
  portal: string;
  /** An origin, with no slash at the end. */
  server: string;
  /** For telling RevenueCat about a purchase made with Stripe. */
  revenueCatKey: string;
}

export interface BillingConfig {
  /** Null until RevenueCat is set up: nobody's payment can be looked up. */
  revenueCat: RevenueCatConfig | null;
  /** Null until Stripe is set up: the website can't sell. */
  stripe: StripeConfig | null;
  /** Null until email is set up. What should be sent waits, and the hourly run says so. */
  mail: MailConfig | null;
  /** Null until Vacation Price Tracker's secrets are set, each long enough. */
  included: IncludedConfig | null;
  /** Whether the website sells in the EU and UK too. */
  europe: boolean;
}

/**
 * Apart from the rest, so that a mistake in Stripe's settings doesn't refuse news of an early end. Null, and not an error,
 * when something is wrong here: what people bought doesn't depend on it. The hourly run says so.
 */
export function includedConfig(env: BillingEnv): IncludedConfig | null {
  const { PINPOINTS_TOKEN: token, PINPOINTS_EMAIL_SECRET: secret } = env;
  if (!token || !secret || token.length < 32 || secret.length < 32) return null;
  const server = env.VPT_SERVER || "https://vacation-price-tracker.ethanasm.me";
  if (!(URL.canParse(server) && new URL(server).origin === server)) return null;
  return { asks: env.INCLUDED_PRO === "on", token, secret, server };
}

export function billingConfig(env: BillingEnv, accounts: AccountsConfig): BillingConfig {
  const revenueCat = env.REVENUECAT_SECRET_KEY && env.REVENUECAT_WEBHOOK_AUTH && env.REVENUECAT_WEBHOOK_SIGNING_SECRET
    ? { secretKey: env.REVENUECAT_SECRET_KEY, webhookAuth: env.REVENUECAT_WEBHOOK_AUTH, webhookSecret: env.REVENUECAT_WEBHOOK_SIGNING_SECRET }
    : null;
  const key = env.STRIPE_SECRET_KEY;
  // Real charges in a test, or a free ride in production, would both be silent.
  if (key && !new RegExp(`^[rs]k_${accounts.mode}_`).test(key)) throw new Error("STRIPE_SECRET_KEY doesn't match BILLING_MODE");
  const server = env.BILLING_SERVER;
  if (server && !(URL.canParse(server) && new URL(server).origin === server)) throw new Error("BILLING_SERVER must be an address without a path");
  const stripe = revenueCat && key && server && env.STRIPE_WEBHOOK_SECRET && env.STRIPE_PORTAL_CONFIGURATION && env.REVENUECAT_STRIPE_PUBLIC_KEY
    ? { secretKey: key, webhookSecret: env.STRIPE_WEBHOOK_SECRET, portal: env.STRIPE_PORTAL_CONFIGURATION, server, revenueCatKey: env.REVENUECAT_STRIPE_PUBLIC_KEY }
    : null;
  return { revenueCat, stripe, mail: env.RESEND_API_KEY ? { key: env.RESEND_API_KEY } : null, included: includedConfig(env), europe: env.SELL_IN_EUROPE === "on" };
}
