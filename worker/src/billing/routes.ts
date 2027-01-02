// Payment routes. While payment is switched off all of this answers null, as if none of it existed.
import { accountsConfig, type AccountsConfig } from "../accounts/config.ts";
import { bearer, cookie, json, readsIncluded, readText, reason, redirect, routeName, SESSION, sessionCookie } from "../accounts/http.ts";
import type { Log } from "../axiom.ts";
import type { AccountDeps } from "../accounts/routes.ts";
import { AccountStore } from "../accounts/store.ts";
import { Billing, CHECKOUT_SECONDS, mayStillRenew } from "./access.ts";
import { type BillingEnv, billingConfig, includedConfig, type Plan, PRODUCTS } from "./config.ts";
import { countryOf, currencyFor, type Currency, needsMail, sellsIn } from "./places.ts";
import { webhookCustomers } from "./revenuecat.ts";
import type { Saved } from "./store.ts";
import { isOpen, type Price } from "./stripe.ts";
import { noteActivity } from "../usage.ts";

const MAX_BODY = 65_536;
const MAX_WEBHOOK = 1_048_576;
const REFRESH_SECONDS = 5;
/** How long prices are kept, so that every visitor doesn't cost a question to Stripe. */
const PRICE_SECONDS = 600;

export interface BillingDeps {
  fetch: typeof fetch;
  now: () => number;
  /** Milliseconds, to tell which of two answers is newer. */
  clock: () => number;
  wait?: (ms: number) => Promise<void>;
  /** Takes no email, name or customer id, or anything else about a person. */
  log: Log;
  /** What Stripe last said its prices are. */
  prices: Map<Currency, { at: number; value: Record<Plan, Price> }>;
}

const defaults: BillingDeps = { fetch: (url, init) => fetch(url, init), now: () => Math.floor(Date.now() / 1000), clock: () => Date.now(), log: (line) => console.error(line), prices: new Map() };

const fail = (log: Log, event: string, path: string, err: unknown) => {
  log(JSON.stringify({ event, path: routeName(path), error: reason(err) }));
  return json({ error: "payment unavailable" }, 503);
};

const planOf = (productId: string) => (Object.keys(PRODUCTS) as Plan[]).find((p) => PRODUCTS[p] === productId) ?? null;

/** With `paymentProblem`, `willRenew` says that the store is still trying to take the payment. */
const describeOne = (s: Saved, now: number) => ({
  store: s.store, plan: planOf(s.productId), trial: s.isTrial, expiresAt: s.expiresAt, willRenew: s.problemSince === null ? s.willRenew : mayStillRenew(s, now), paymentProblem: s.problemSince !== null,
});

/** What the account routes need to know about payment. */
export function accountHooks(env: BillingEnv, overrides: Partial<BillingDeps> = {}): Pick<AccountDeps, "describe" | "afterSignIn" | "isTester" | "beforeDelete" | "afterDelete"> {
  const deps = { ...defaults, ...overrides };
  const billing = () => {
    const accounts = accountsConfig(env);
    if (!accounts) throw new Error("switched off");
    return new Billing(accounts, billingConfig(env, accounts), deps);
  };
  return {
    isTester: async (userId) => billing().isTester(userId),
    beforeDelete: (userId) => billing().close(userId, deps.now()),
    afterDelete: (userId) => billing().forget(userId),
    async afterSignIn(userId) {
      if (!includedConfig(env)) return;
      try {
        await billing().askIncludedSoon(userId);
      } catch (err) {
        deps.log(JSON.stringify({ event: "included_check_failed", error: reason(err) }));
      }
    },
    async describe(userId, included, all) {
      const b = billing();
      const { until, bundledUntil: bundled, free, subscriptions } = await b.access(userId, deps.now(), all);
      const bundledUntil = included ? bundled : null;
      const access = until !== null || bundledUntil !== null;
      if (access) await noteActivity(accountsConfig(env)!.db, userId, deps.now(), deps.log);
      return { access, until, ...(bundledUntil !== null && { bundledUntil }), free, subscriptions: subscriptions.map((s) => describeOne(s, deps.now())), trialUsed: await b.store.trialUsed(userId), canSubscribe: b.stripe !== null, ...(!access && await b.store.stripeCustomer(userId) !== null && { beenToPay: true }), ...(env.FREE_MAP === "on" && { freeMap: true }) };
    },
  };
}

export async function handleBilling(request: Request, env: BillingEnv, overrides: Partial<BillingDeps> = {}): Promise<Response | null> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/billing/")) return null;
  const deps = { ...defaults, ...overrides };
  try {
    const accounts = accountsConfig(env);
    if (!accounts) return null;
    return await route(request, url, accounts, new Billing(accounts, billingConfig(env, accounts), deps), deps);
  } catch (err) {
    return fail(deps.log, "billing_failed", url.pathname, err);
  }
}

/** Why nobody can subscribe from there now, or null when they can. */
function notSold(country: string, mode: AccountsConfig["mode"], billing: Billing, log: Log): Response | null {
  if (!sellsIn(country, mode, billing.config.europe)) return json({ error: "not sold there" }, 403);
  if (billing.stripe && (billing.config.mail || !needsMail(country))) return null;
  if (billing.stripe) log(JSON.stringify({ event: "email_misconfigured" }));
  return json({ error: "not for sale here" }, 503);
}

/** What someone from there pays. `fresh` is for charging it: Stripe's price may have changed since. */
async function pricesFor(country: string, billing: Billing, deps: BillingDeps, now: number, fresh = false): Promise<Record<Plan, Price>> {
  const currency = currencyFor(country);
  const kept = deps.prices.get(currency);
  if (!fresh && kept && kept.at > now - PRICE_SECONDS) return kept.value;
  const value = await billing.stripe!.prices(currency);
  deps.prices.set(currency, { at: now, value });
  return value;
}

async function route(request: Request, url: URL, accounts: AccountsConfig, billing: Billing, deps: BillingDeps): Promise<Response> {
  const path = url.pathname;
  const now = deps.now();
  if (path === "/api/billing/webhooks/stripe" && request.method === "POST") return stripeWebhook(request, billing, accounts.mode, deps.log, now);
  if (path === "/api/billing/webhooks/revenuecat" && request.method === "POST") return revenueCatWebhook(request, billing, now);

  const country = countryOf(request);
  // The iPhone app sends its session in a header, and Apple takes its payments.
  const app = bearer(request);
  if (app && path !== "/api/billing/refresh") return json({ error: "not found" }, 404);
  const token = app ?? cookie(request, SESSION);
  const session = async () => (token ? await new AccountStore(accounts.db).session(token, now) : null);
  /** Reading a session can extend it, and then its cookie has to be extended too. */
  const extend = (res: Response, extended: boolean | undefined) => {
    if (extended && !app) res.headers.append("set-cookie", sessionCookie(token!));
    return res;
  };

  if (path === "/api/billing/return" && request.method === "GET") {
    const who = await session();
    return extend(await checkoutReturn(url, who?.userId ?? null, billing, deps.log, now), who?.extended);
  }
  if (path === "/api/billing/prices" && request.method === "GET") {
    const no = notSold(country, accounts.mode, billing, deps.log);
    if (no) return no;
    const { monthly, yearly } = await pricesFor(country, billing, deps, now);
    return json({ currency: monthly.currency, taxIncluded: monthly.taxIncluded, monthly: monthly.amount, yearly: yearly.amount });
  }
  if (path === "/api/billing/withdrawal" && request.method === "GET") {
    const who = await session();
    if (!who) return json({ error: "signed out" }, 401);
    const found = await billing.withdrawable(who.userId, now);
    return extend(json(found ? { until: found.until, refund: found.refund, subscriptions: found.parts.length, unrefunded: found.parts.filter((p) => p.tooLate).length } : { until: null }), who.extended);
  }
  if (request.method !== "POST" || !["checkout", "portal", "refresh", "withdrawal"].includes(path.slice("/api/billing/".length))) {
    return json({ error: "not found" }, 404);
  }

  const text = await readText(request, MAX_BODY);
  if (text === null) return json({ error: "too large" }, 413);
  let body: Record<string, unknown> = {};
  try {
    if (text) body = Object(JSON.parse(text)) as Record<string, unknown>;
  } catch {
    return json({ error: "bad request" }, 400);
  }
  if (!app && request.headers.get("origin") !== url.origin) return json({ error: "wrong origin" }, 403);
  const who = await session();
  if (!who) return json({ error: "signed out" }, 401);
  const sale = { no: () => notSold(country, accounts.mode, billing, deps.log), prices: () => pricesFor(country, billing, deps, now, true) };
  return extend(await signedIn(path, body, who.userId, sale, billing, now, readsIncluded(request)), who.extended);
}

async function signedIn(path: string, body: Record<string, unknown>, userId: string, sale: { no: () => Response | null; prices: () => Promise<Record<Plan, Price>> }, billing: Billing, now: number, included: boolean): Promise<Response> {
  if (path === "/api/billing/refresh") {
    // RevenueCat's limit is shared by everyone, so nobody gets to ask in a loop.
    const turn = await billing.store.takeTurn(userId, "refresh_at", REFRESH_SECONDS, now);
    if (turn) {
      await billing.askIncludedSoon(userId);
      await billing.refresh(userId, now);
    }
    const look = async () => {
      const { until, bundledUntil } = await billing.access(userId, now);
      return until !== null || (included && bundledUntil !== null);
    };
    if (await look()) return json({ access: true });
    const pending = await billing.waiting(userId, now, turn);
    // `later` says to ask again after REFRESH_SECONDS.
    if (pending === null) return json({ access: false, later: true });
    // A purchase whose news got lost has opened it now.
    const access = !pending && await look();
    return json({ access, ...(!access && { pending }) });
  }
  if (!billing.stripe) return json({ error: "not for sale here" }, 503);
  if (path === "/api/billing/portal") {
    const customer = await billing.store.stripeCustomer(userId);
    return customer ? json({ url: await billing.stripe.portal(customer) }) : json({ error: "no web subscription" }, 404);
  }
  if (path === "/api/billing/withdrawal") return withdraw(userId, billing, now);
  const plan = body.plan;
  if (plan !== "monthly" && plan !== "yearly") return json({ error: "bad request" }, 400);
  const no = sale.no();
  if (no) return no;
  const price = (await sale.prices())[plan];
  // What the page said, or nobody has agreed to it.
  if (body.amount !== price.amount || body.currency !== price.currency) return json({ error: "price changed" }, 409);
  // One at a time, or two taps could leave two pages open that can both be paid.
  if (!(await billing.store.takeTurn(userId, "checkout_at", CHECKOUT_SECONDS, now))) return json({ error: "already opening" }, 429);
  try {
    return await checkout(userId, price, body.trial === true, billing, billing.stripe, now);
  } finally {
    await billing.store.endTurn(userId, "checkout_at", now);
  }
}

/** Holds the turn at opening a payment page, so that nothing is bought meanwhile. */
async function withdraw(userId: string, billing: Billing, now: number): Promise<Response> {
  if (!(await billing.store.takeTurn(userId, "checkout_at", CHECKOUT_SECONDS, now))) return json({ error: "already working on it" }, 429);
  try {
    const done = await billing.withdraw(userId, now);
    return done ? json(done) : json({ error: "nothing to withdraw from" }, 409);
  } finally {
    await billing.store.endTurn(userId, "checkout_at", now);
  }
}

/** `promised` is whether the page said the first days are free. */
async function checkout(userId: string, price: Price, promised: boolean, billing: Billing, stripe: NonNullable<Billing["stripe"]>, now: number): Promise<Response> {
  // Or the old subscription would look like one that they are still paying for.
  await billing.finishUnended(userId, now);
  // Asked fresh, so a purchase made on iPhone a moment ago isn't paid for twice.
  await billing.refresh(userId, now);
  // The same for a plan at Vacation Price Tracker that began since.
  await billing.askIncludedSoon(userId);
  const { until, bundledUntil, subscriptions } = await billing.access(userId, now);
  // Nor does anyone pay beside a plan at Vacation Price Tracker that includes it.
  if (until !== null || bundledUntil !== null) return json({ error: "already subscribed" }, 409);
  // The store is still trying to take that payment, and would go on beside a new subscription.
  if (subscriptions.some((s) => s.problemSince !== null && mayStillRenew(s, now))) return json({ error: "payment failed" }, 409);

  const known = await billing.store.stripeCustomer(userId);
  let customer = known;
  if (!customer || !(await stripe.customerExists(customer))) {
    customer = await stripe.createCustomer(userId, known);
    await billing.store.keepStripeCustomer(userId, customer);
  } else {
    await stripe.expireOpenSessions(customer);
    const running = await stripe.subscriptions(customer);
    // One whose payment was given back opens nothing, and ends below if Stripe couldn't end it before.
    const refunded = await billing.store.refunds(userId);
    const paid = running.find((s) => isOpen(s) && !refunded.has(s.id));
    if (paid) {
      // The news never reached us.
      await billing.follow(userId, paid.id, now);
      if ((await billing.access(userId, now)).until !== null) return json({ error: "already subscribed" }, 409);
      throw new Error("Stripe has a subscription that RevenueCat doesn't");
    }
    if (running.some((s) => s.status === "past_due" && !s.ends)) return json({ error: "payment failed" }, 409);
    // Paid for, and the payment is still on its way.
    for (const s of running) if (s.status === "incomplete" && await stripe.onItsWay(s.id)) return json({ error: "payment pending" }, 409);
    // They cancelled it, Stripe has stopped trying, or its first payment never went through. It could still be paid beside the new one.
    for (const s of running) await stripe.cancel(s.id);
  }
  const trial = !(await billing.store.trialUsed(userId));
  // Used since the page was drawn, perhaps on an iPhone: nobody who was told "free" gets a page that charges today.
  if (promised && !trial) return json({ error: "trial already used" }, 409);
  const page = await stripe.checkout({ userId, customer, price, trial });
  if (!(await billing.store.exists(userId))) {
    // Deleted while this was opening: nobody could use what it sells.
    await stripe.expireOpenSessions(customer);
    return json({ error: "signed out" }, 401);
  }
  return json({ url: page });
}

/** Where Stripe sends people after paying. The webhook does the same work if this doesn't get to. */
async function checkoutReturn(url: URL, userId: string | null, billing: Billing, log: Log, now: number): Promise<Response> {
  let result = "checking";
  try {
    const id = url.searchParams.get("session_id") ?? "";
    if (billing.stripe && userId && /^cs_\w{1,250}$/.test(id)) {
      const session = await billing.stripe.session(id);
      if (billing.stripe.ours(session) && session.userId === userId && session.status === "complete" && session.subscription) await billing.follow(userId, session.subscription, now);
    }
  } catch (err) {
    fail(log, "checkout_return_failed", url.pathname, err);
  }
  // Whatever went wrong above, the webhook may already have done it.
  if (userId && (await billing.access(userId, now)).until !== null) result = "done";
  return redirect(`/account?subscribe=${result}`);
}

async function stripeWebhook(request: Request, billing: Billing, mode: AccountsConfig["mode"], log: Log, now: number): Promise<Response> {
  if (!billing.stripe) return json({ error: "not set up" }, 503);
  const body = await readText(request, MAX_WEBHOOK);
  const news = body === null ? null : await billing.stripe.webhookNews(request, body, now);
  if (!news) return json({ error: "not from Stripe" }, 400);
  // Anything that fails is a 503, and Stripe sends it again.
  if (news !== "other" && "refundedTo" in news) await billing.refundedTo(news.refundedTo, now);
  else if (news !== "other") {
    await billing.follow(news.userId, news.subscription, now);
    // Gone when the account was deleted meanwhile, which undoes the sale.
    if (news.bought && await billing.store.exists(news.userId)) {
      // A VPN gets past the check before the sale. What they bought stays, and somebody has to look at it
      // before the first charge. Only here, as the return page would say it twice.
      const sold = await billing.stripe.soldTo(news.subscription);
      if (!sold) throw new Error("Stripe doesn't say yet where a buyer lives");
      // The log says only the country. Whose sale it is stands in our own database.
      await billing.store.keepCountry(news.userId, news.subscription, sold);
      if (!sellsIn(sold, mode, billing.config.europe)) log(JSON.stringify({ event: "sold_elsewhere", country: sold }));
    }
  }
  return json({ received: true });
}

async function revenueCatWebhook(request: Request, billing: Billing, now: number): Promise<Response> {
  const { revenueCat } = billing.config;
  if (!revenueCat) return json({ error: "not set up" }, 503);
  const body = await readText(request, MAX_WEBHOOK);
  const changed = body === null ? null : await webhookCustomers(revenueCat, request, body, now);
  if (!changed) return json({ error: "not from RevenueCat" }, 400);
  // Ids that aren't accounts belong to iPhones nobody has signed in on, or to deleted accounts.
  for (const id of changed.ids) if (await billing.store.exists(id)) await billing.refresh(id, now, changed.movedFrom.includes(id));
  return json({ received: true });
}
