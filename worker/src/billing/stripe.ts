// Stripe, over its HTTP API. It sells on the website only; RevenueCat keeps the record of who paid.
import { hexMacMatches } from "../accounts/crypto.ts";
import { APP, type Plan, PRODUCTS, type StripeConfig, TRIAL_DAYS, WITHDRAWAL_DAYS } from "./config.ts";
import type { Currency } from "./places.ts";

const API = "https://api.stripe.com/v1";
/** The same in all four of the owner's apps, on requests and on our webhook endpoint. The portal's browser binding needs it. */
const VERSION = "2026-12-16.endive";
const TIMEOUT_MS = 10_000;
const MAX_WEBHOOK_AGE = 300;

export class StripeError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(`Stripe answered ${status} ${code}`);
  }
}

export interface StripeSubscription {
  id: string;
  status: string;
  created: number;
  product: string | null;
  /** The current period. It moves on when a renewal is due, before that is paid. */
  startedAt: number;
  endsAt: number;
  /** Set to end, and when that was asked for. */
  ends: boolean;
  cancelledAt: number | null;
  /** When it was over. */
  endedAt: number | null;
  /** Stripe gave up on a payment. */
  unpaid: boolean;
  trialEndsAt: number | null;
  /** When the current period's payment was given back. We write this down ourselves, so Stripe's answer never has it. */
  refundedAt: number | null;
}

export interface CheckoutSession {
  id: string;
  url: string | null;
  status: string;
  app: string | undefined;
  /** The public address of the server that opened it. Test servers can share a Stripe sandbox. */
  server: string | undefined;
  userId: string | undefined;
  subscription: string | null;
}

interface RawSession {
  id: string;
  url?: string | null;
  status?: string;
  metadata?: Record<string, string>;
  subscription?: string | { id: string } | null;
  customer_details?: { address?: { country?: string | null } | null } | null;
}

const toSession = (s: RawSession): CheckoutSession => ({
  id: s.id, url: s.url ?? null, status: s.status ?? "", app: s.metadata?.app, server: s.metadata?.server, userId: s.metadata?.app_user_id,
  subscription: typeof s.subscription === "string" ? s.subscription : s.subscription?.id ?? null,
});

interface RawSubscription {
  cancel_at_period_end?: boolean;
  cancel_at?: number | null;
  id: string;
  status: string;
  created: number;
  canceled_at?: number | null;
  ended_at?: number | null;
  trial_end?: number | null;
  cancellation_details?: { reason?: string | null } | null;
  metadata?: Record<string, string>;
  items?: { data?: { current_period_start?: number; current_period_end?: number; price?: { id?: string; product?: string; lookup_key?: string | null } }[] };
}

const toSubscription = (s: RawSubscription): StripeSubscription => {
  const item = s.items?.data?.[0];
  return {
    id: s.id, status: s.status, created: s.created, product: item?.price?.lookup_key ?? null,
    startedAt: item?.current_period_start ?? 0, endsAt: item?.current_period_end ?? 0,
    ends: s.cancel_at_period_end === true || !!s.cancel_at, cancelledAt: s.canceled_at ?? null, endedAt: s.ended_at ?? null,
    unpaid: s.cancellation_details?.reason === "payment_failed", trialEndsAt: s.trial_end ?? null, refundedAt: null,
  };
};
/** What a plan costs, as Stripe has it, in the smallest unit of its currency. */
export interface Price {
  id: string;
  amount: number;
  currency: Currency;
  /** False where tax comes on top. */
  taxIncluded: boolean;
}

/** One running subscription, and the last payment for it. */
export interface Contract {
  subscription: string;
  /** Until when it can be withdrawn from, in Unix seconds. */
  until: number;
  currency: string;
  charge: Charge | null;
}
export interface Charge { invoice: string; amount: number; currency: string; paidAt: number }

/** The next payment for a yearly subscription. */
export interface Renewal {
  at: number;
  amount: number;
  currency: string;
  /** The first payment, when a trial ends. */
  trial: boolean;
  /** What was paid last, or null when nothing was. */
  last: number | null;
}

interface RawPrice {
  id: string;
  product: string;
  lookup_key: string | null;
  currency?: string;
  unit_amount?: number | null;
  currency_options?: Record<string, { unit_amount?: number | null; tax_behavior?: string | null }>;
}

interface RawInvoice {
  id: string;
  amount_paid: number;
  currency: string;
  created: number;
  status_transitions?: { paid_at?: number | null };
  lines?: { data?: { amount: number; period: { start: number } }[] };
}

/** A subscription, an invoice or a charge, as a webhook has it. */
interface RawEvent {
  id: string;
  status: string;
  metadata?: Record<string, string>;
  customer?: string | { id: string } | null;
  parent?: { subscription_details?: { subscription?: string | { id: string }; metadata?: Record<string, string> | null } | null } | null;
}

/** The day itself doesn't count, so the last day is a whole one. */
const WITHDRAWAL_SECONDS = (WITHDRAWAL_DAYS + 1) * 86_400;
const OVER = new Set(["canceled", "incomplete_expired"]);
/** Whether it is paid for, or in its trial. No other status opens anything. */
export const isOpen = (s: Pick<StripeSubscription, "status">) => s.status === "active" || s.status === "trialing";
/** Whether it is over for good, so that nothing can be charged for it any more. */
export const isOver = (s: Pick<StripeSubscription, "status">) => OVER.has(s.status);

/** What a webhook says has happened: to one of our subscriptions, or to somebody's payment. */
export type StripeNews =
  /** `bought` is whether it has just been bought. */
  | { subscription: string; userId: string; bought: boolean }
  /** Whether the customer is one of ours isn't known yet. */
  | { refundedTo: string };

export class Stripe {
  constructor(private readonly config: StripeConfig, private readonly fetchImpl: typeof fetch) {}

  private async call<T>(method: "GET" | "POST" | "DELETE", path: string, fields: Record<string, string> = {}, idempotencyKey?: string): Promise<T> {
    const form = new URLSearchParams(fields);
    const query = method === "GET" && form.size ? `?${form}` : "";
    const res = await this.fetchImpl(`${API}${path}${query}`, {
      method,
      headers: {
        authorization: `Bearer ${this.config.secretKey}`,
        "stripe-version": VERSION,
        ...(method === "POST" ? { "content-type": "application/x-www-form-urlencoded" } : {}),
        ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}),
      },
      ...(method === "POST" ? { body: form.toString() } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: { code?: string; type?: string } } | null;
      throw new StripeError(res.status, body?.error?.code ?? body?.error?.type ?? "unknown");
    }
    return (await res.json()) as T;
  }

  /** `replaces` is a customer that no longer exists, so that asking again doesn't return it. */
  async createCustomer(userId: string, replaces: string | null): Promise<string> {
    const { id } = await this.call<{ id: string }>("POST", "/customers", { "metadata[app]": APP, "metadata[app_user_id]": userId },
      `${APP}-customer-${userId}${replaces ? `-${replaces}` : ""}`);
    return id;
  }

  async customerExists(customer: string): Promise<boolean> {
    try {
      return !(await this.call<{ deleted?: boolean }>("GET", `/customers/${encodeURIComponent(customer)}`)).deleted;
    } catch (err) {
      if (err instanceof StripeError && err.status === 404) return false;
      throw err;
    }
  }

  /**
   * Our product for each of Stripe's own ids. RevenueCat names a Stripe purchase by its product or
   * its price, and both are different in test and live. People keep paying a price after it is
   * archived, and Stripe leaves those out unless asked.
   */
  catalog(): Promise<Map<string, string>> {
    this.known ??= this.readCatalog().catch((err: unknown) => {
      this.known = null;
      throw err;
    });
    return this.known;
  }
  /** One request to us can look up many accounts. */
  private known: Promise<Map<string, string>> | null = null;

  private async readCatalog(): Promise<Map<string, string>> {
    const lists = await Promise.all(["true", "false"].map((active) => this.call<{ data: { id: string; product: string; lookup_key: string | null }[] }>(
      "GET", "/prices", { "lookup_keys[0]": PRODUCTS.monthly, "lookup_keys[1]": PRODUCTS.yearly, active, limit: "100" })));
    return new Map(lists.flatMap((l) => l.data).flatMap((p) => (p.lookup_key ? [[p.id, p.lookup_key], [p.product, p.lookup_key]] : [])));
  }

  /**
   * Both plans in one currency. The page shows these and Checkout charges them, so they are never
   * worked out here. Outside the US the law wants VAT inside the price, so one without is refused.
   */
  async prices(currency: Currency): Promise<Record<Plan, Price>> {
    const { data } = await this.call<{ data: RawPrice[] }>("GET", "/prices", {
      "lookup_keys[0]": PRODUCTS.monthly, "lookup_keys[1]": PRODUCTS.yearly, active: "true", limit: "10", "expand[0]": "data.currency_options",
    });
    const one = (plan: Plan): Price => {
      const price = data.find((p) => p.lookup_key === PRODUCTS[plan]);
      const own = price?.currency_options?.[currency];
      const amount = own?.unit_amount ?? (price?.currency === currency ? price.unit_amount : null);
      if (!price || !amount) throw new Error(`no ${currency} price for ${PRODUCTS[plan]}`);
      const taxIncluded = own?.tax_behavior === "inclusive";
      if (taxIncluded !== (currency !== "usd")) throw new Error(`the ${currency} price for ${PRODUCTS[plan]} treats tax the wrong way`);
      return { id: price.id, amount, currency, taxIncluded };
    };
    return { monthly: one("monthly"), yearly: one("yearly") };
  }

  /** One subscription, or null when it is over. */
  async running(id: string): Promise<StripeSubscription | null> {
    try {
      const s = toSubscription(await this.call<RawSubscription>("GET", `/subscriptions/${encodeURIComponent(id)}`));
      return isOver(s) ? null : s;
    } catch (err) {
      if (err instanceof StripeError && err.status === 404) return null;
      throw err;
    }
  }

  /** Every subscription that hasn't ended. */
  async subscriptions(customer: string): Promise<StripeSubscription[]> {
    const { data } = await this.call<{ data: RawSubscription[] }>(
      "GET", "/subscriptions", { customer, limit: "100" });
    // Stripe leaves out cancelled ones itself.
    return data.map(toSubscription).filter((s) => !isOver(s));
  }

  /** Every subscription this customer has had, the ended ones too. */
  async history(customer: string): Promise<StripeSubscription[]> {
    try {
      const { data } = await this.call<{ data: RawSubscription[] }>("GET", "/subscriptions", { customer, status: "all", limit: "100" });
      const found = data.map(toSubscription);
      if (found.every((s) => s.product)) return found;
      // A price loses its name when a newer one takes it. Its product still tells what was bought.
      const names = await this.catalog();
      return found.map((s, i) => {
        const price = data[i]!.items?.data?.[0]?.price;
        return { ...s, product: s.product ?? names.get(price?.id ?? "") ?? names.get(price?.product ?? "") ?? null };
      });
    } catch (err) {
      // The customer was deleted, and its subscriptions with it.
      if (err instanceof StripeError && err.code === "resource_missing") return [];
      throw err;
    }
  }

  /** Where the buyer of a subscription told Stripe they live, or null while Stripe doesn't say. */
  async soldTo(subscription: string): Promise<string | null> {
    const { data } = await this.call<{ data: RawSession[] }>("GET", "/checkout/sessions", { subscription, limit: "1" });
    return data[0]?.customer_details?.address?.country ?? null;
  }

  /**
   * Whether the first payment of an "incomplete" subscription may still go through: its payment page was finished, and
   * the payment wasn't declined since, as one from a bank account can be days later.
   */
  async onItsWay(subscription: string): Promise<boolean> {
    const { data: [session] } = await this.call<{ data: RawSession[] }>("GET", "/checkout/sessions", { subscription, limit: "1" });
    if (session?.status !== "complete") return false;
    const { data: [invoice] } = await this.call<{ data: { id: string }[] }>("GET", "/invoices", { subscription, limit: "1" });
    if (!invoice) return true;
    const { data } = await this.call<{ data: { payment?: { payment_intent?: { status: string } | null } }[] }>(
      "GET", "/invoice_payments", { invoice: invoice.id, limit: "10", "expand[0]": "data.payment.payment_intent" });
    const states = data.flatMap(({ payment }) => payment?.payment_intent?.status ?? []);
    return !states.length || states.some((s) => s !== "requires_payment_method" && s !== "canceled");
  }

  /** Ends it now. One that is already over is fine. */
  async cancel(subscription: string): Promise<void> {
    try {
      await this.call("DELETE", `/subscriptions/${encodeURIComponent(subscription)}`);
    } catch (err) {
      if (!(err instanceof StripeError && err.status === 404)) throw err;
    }
  }

  /** Closes payment pages left open, so none of them can be paid after this. */
  async expireOpenSessions(customer: string): Promise<void> {
    const { data } = await this.call<{ data: { id: string }[] }>("GET", "/checkout/sessions", { customer, status: "open", limit: "100" });
    for (const s of data) await this.call("POST", `/checkout/sessions/${encodeURIComponent(s.id)}/expire`);
  }

  async checkout(o: { userId: string; customer: string; price: Price; trial: boolean }): Promise<string> {
    const session = toSession(await this.call<RawSession>("POST", "/checkout/sessions", {
      mode: "subscription",
      "managed_payments[enabled]": "true",
      "line_items[0][price]": o.price.id,
      "line_items[0][quantity]": "1",
      // Dollars too, or Stripe picks a currency by where it thinks the buyer is.
      currency: o.price.currency,
      customer: o.customer,
      client_reference_id: o.userId,
      payment_method_collection: "always",
      ...(o.trial ? { "subscription_data[trial_period_days]": String(TRIAL_DAYS) } : {}),
      "metadata[app]": APP,
      "metadata[app_user_id]": o.userId,
      "metadata[server]": this.config.server,
      "subscription_data[metadata][app]": APP,
      "subscription_data[metadata][app_user_id]": o.userId,
      "subscription_data[metadata][server]": this.config.server,
      "branding_settings[display_name]": "Pinpoints",
      "branding_settings[icon][type]": "url",
      "branding_settings[icon][url]": `${this.config.server}/icon.png`,
      // Stripe fills in the braces itself.
      success_url: `${this.config.server}/api/billing/return?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${this.config.server}/account?subscribe=cancelled`,
    }));
    if (!session.url) throw new Error("Stripe made a checkout without an address");
    return session.url;
  }

  async session(id: string): Promise<CheckoutSession> {
    return toSession(await this.call<RawSession>("GET", `/checkout/sessions/${encodeURIComponent(id)}`));
  }

  /** Whether this app opened a checkout, and this server. */
  ours(session: CheckoutSession): boolean {
    return session.app === APP && session.server === this.config.server;
  }

  /** Where someone changes their card, pays an overdue bill or cancels. */
  async portal(customer: string): Promise<string> {
    const { url } = await this.call<{ url: string }>("POST", "/billing_portal/sessions", { customer, configuration: this.config.portal, return_url: `${this.config.server}/account` });
    return url;
  }

  /**
   * Keeps two settings of our billing page in Stripe, and says whether they had to be changed. A link to the page
   * isn't tied to the browser that opened it: someone who comes back from Cash App in another browser would be stuck, and
   * our links only ever go to the person who pressed the button. Stripe's dashboard can't set that one. The list of
   * invoices is off, because paying a bill from it leaves the old card on the plan.
   */
  async keepPortal(): Promise<boolean> {
    const path = `/billing_portal/configurations/${encodeURIComponent(this.config.portal)}`;
    type Portal = { features?: { browser_binding?: { enabled?: boolean }; invoice_history?: { enabled?: boolean } } };
    const right = ({ features }: Portal) => !features?.browser_binding?.enabled && features?.invoice_history?.enabled === false;
    if (right(await this.call<Portal>("GET", path))) return false;
    if (!right(await this.call<Portal>("POST", path, { "features[browser_binding][enabled]": "false", "features[invoice_history][enabled]": "false" }))) throw new Error("the billing page's settings didn't change");
    return true;
  }

  /** Who paid and where, as they told Stripe in their newest finished checkout. */
  async contact(customer: string): Promise<{ email: string | null; country: string | null }> {
    const { data } = await this.call<{ data: { customer_details?: { email?: string | null; address?: { country?: string | null } | null } | null }[] }>(
      "GET", "/checkout/sessions", { customer, status: "complete", limit: "1" });
    const details = data[0]?.customer_details;
    return { email: details?.email ?? null, country: details?.address?.country ?? null };
  }

  /**
   * This customer's running subscriptions, newest first, and until when each can be withdrawn from: 14
   * days from subscribing, from the first payment and from each yearly renewal. The EU and UK differ
   * on the last two, and this gives everyone the wider rule. It says nothing about where they live.
   */
  async contracts(customer: string): Promise<Contract[]> {
    const { data } = await this.call<{ data: (RawSubscription & { currency: string })[] }>("GET", "/subscriptions", { customer, limit: "100" });
    const found: Contract[] = [];
    for (const s of data.filter((s) => !isOver(s)).sort((a, b) => b.created - a.created)) {
      const charges = await this.charges(s.id);
      const last = charges[0] ?? null;
      const yearly = toSubscription(s).product === PRODUCTS.yearly;
      const from = last && (charges.length === 1 || yearly) ? Math.max(s.created, last.paidAt) : s.created;
      found.push({ subscription: s.id, until: from + WITHDRAWAL_SECONDS, currency: s.currency, charge: last });
    }
    return found;
  }

  /** What was paid for a subscription, newest first. */
  async charges(subscription: string): Promise<Charge[]> {
    const { data } = await this.call<{ data: RawInvoice[] }>("GET", "/invoices", { subscription, status: "paid", limit: "100" });
    return data.filter((i) => i.amount_paid > 0)
      .map((i) => ({ invoice: i.id, amount: i.amount_paid, currency: i.currency, paidAt: i.status_transitions?.paid_at ?? i.created }))
      .sort((a, b) => b.paidAt - a.paidAt);
  }

  /** Whether all that was paid for the current period has been given back. Part of it, or an earlier period's, doesn't count. */
  async givenBack(s: StripeSubscription): Promise<boolean> {
    const { data } = await this.call<{ data: RawInvoice[] }>("GET", "/invoices", { subscription: s.id, status: "paid", limit: "100" });
    const current = data.filter((i) => i.amount_paid > 0 && i.lines?.data?.some((l) => l.amount > 0 && l.period.start >= s.startedAt));
    for (const i of current) if ((await this.payments(i.id)).some((p) => p.left > 0)) return false;
    return current.length > 0;
  }

  /** The currency of the newest running subscription if it is set to end, or else null. */
  async ending(customer: string): Promise<string | null> {
    const { data } = await this.call<{ data: (RawSubscription & { currency: string })[] }>("GET", "/subscriptions", { customer, limit: "100" });
    const newest = data.filter((s) => !isOver(s)).sort((a, b) => b.created - a.created)[0];
    return newest && (newest.cancel_at_period_end || newest.cancel_at) ? newest.currency : null;
  }

  /** A customer's next yearly payment, or null when none is coming. */
  async renewal(customer: string): Promise<Renewal | null> {
    const { data } = await this.call<{ data: RawSubscription[] }>("GET", "/subscriptions", { customer, limit: "100" });
    const due = (s: RawSubscription) => s.items?.data?.[0]?.current_period_end ?? 0;
    const next = data
      .filter((s) => isOpen(s) && !s.cancel_at_period_end && !s.cancel_at && toSubscription(s).product === PRODUCTS.yearly)
      .sort((a, b) => due(a) - due(b))[0];
    if (!next) return null;
    // The price they subscribed at, which can be an older one than we sell now. A list can't be asked for this much detail.
    const s = await this.call<{ currency: string; items: { data: { current_period_end?: number; price: RawPrice }[] } }>(
      "GET", `/subscriptions/${encodeURIComponent(next.id)}`, { "expand[0]": "items.data.price.currency_options" });
    const item = s.items.data[0];
    const amount = item?.price.currency_options?.[s.currency]?.unit_amount ?? (item?.price.currency === s.currency ? item.price.unit_amount : null);
    if (!item?.current_period_end || !amount) throw new Error("a subscription without its next payment");
    const last = (await this.charges(next.id)).find((c) => c.currency === s.currency);
    return { at: item.current_period_end, amount, currency: s.currency, trial: next.status === "trialing", last: last?.amount ?? null };
  }

  /** The payments behind an invoice, and how much of each hasn't been given back. */
  async payments(invoice: string): Promise<{ id: string; left: number }[]> {
    type Intent = { id: string; latest_charge?: { amount_captured?: number; amount_refunded?: number } | null };
    const { data } = await this.call<{ data: { payment?: { payment_intent?: Intent | null } }[] }>(
      "GET", "/invoice_payments", { invoice, status: "paid", limit: "10", "expand[0]": "data.payment.payment_intent.latest_charge" });
    const found = data.flatMap(({ payment }) => (payment?.payment_intent ? [payment.payment_intent] : []));
    if (!found.length) throw new Error("no payment found for an invoice");
    return found.map(({ id, latest_charge: charge }) => {
      // Never taken for "nothing left to give back".
      if (typeof charge?.amount_captured !== "number" || typeof charge.amount_refunded !== "number") throw new Error("a payment without its amounts");
      return { id, left: Math.max(0, charge.amount_captured - charge.amount_refunded) };
    });
  }

  /**
   * Gives back what is left of one invoice's payment. Asking again gives nothing more. `tries` is how
   * often it has failed: Stripe repeats its first answer to a key for a day, a failure too.
   */
  async refund(invoice: string, tries: number): Promise<void> {
    for (const { id, left } of await this.payments(invoice)) {
      if (!left) continue;
      try {
        await this.call("POST", "/refunds", { payment_intent: id, reason: "requested_by_customer", "metadata[app]": APP }, `${APP}-withdrawal-${id}-${tries}`);
      } catch (err) {
        if (!(err instanceof StripeError && err.code === "charge_already_refunded")) throw err;
      }
    }
  }

  /** What a webhook is about, "other" when it isn't for us, or null when it isn't from Stripe. */
  async webhookNews(request: Request, body: string, now: number): Promise<StripeNews | "other" | null> {
    const parts = (request.headers.get("stripe-signature") ?? "").split(",").map((p) => p.trim().split("=") as [string, string?]);
    const at = parts.find(([k]) => k === "t")?.[1];
    if (!at || !/^\d+$/.test(at) || Math.abs(now - Number(at)) > MAX_WEBHOOK_AGE) return null;
    // More than one while a signing secret is being replaced.
    const checks = await Promise.all(parts.filter(([k]) => k === "v1").map(([, v]) => hexMacMatches(this.config.webhookSecret, `${at}.${body}`, v ?? "")));
    if (!checks.includes(true)) return null;
    const { type, data } = JSON.parse(body) as { type?: string; data?: { object?: RawEvent; previous_attributes?: { status?: string } } };
    const o = data?.object;
    if (type === "charge.refunded" && o) {
      const customer = typeof o.customer === "string" ? o.customer : o.customer?.id;
      return customer ? { refundedTo: customer } : "other";
    }
    const isSubscription = type?.startsWith("customer.subscription.");
    if (!o || !(isSubscription || type === "invoice.paid")) return "other";
    // An invoice carries a copy of its subscription's metadata.
    const about = o.parent?.subscription_details;
    const [id, metadata] = isSubscription ? [o.id, o.metadata] : [typeof about?.subscription === "string" ? about.subscription : about?.subscription?.id, about?.metadata];
    // Every endpoint hears about every subscription, from the other apps and from test servers.
    if (!id || metadata?.app !== APP || metadata.server !== this.config.server || !metadata.app_user_id) return "other";
    // One without a trial starts as "incomplete", until its first payment has gone through.
    const bought = isSubscription === true && isOpen(o) && (type === "customer.subscription.created" || data?.previous_attributes?.status === "incomplete");
    return { subscription: id, userId: metadata.app_user_id, bought };
  }
}
