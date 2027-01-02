import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APP_TOKEN } from "../src/accounts/http.ts";
import { AccountStore } from "../src/accounts/store.ts";
import { handleAccounts } from "../src/accounts/routes.ts";
import type { BillingEnv } from "../src/billing/config.ts";
import { renewsMail } from "../src/billing/mail.ts";
import { accountHooks, type BillingDeps, handleBilling } from "../src/billing/routes.ts";
import { BillingStore } from "../src/billing/store.ts";
import { hourly } from "../src/hourly.ts";
import { handlePage } from "../src/gate.ts";
import { noteActivity } from "../src/usage.ts";
import { testD1 } from "./d1.ts";

const ORIGIN = "https://pinpoints.example";
/** Not the address in the request, which `wrangler dev` changes. */
const SERVER = "http://anna.localhost:8787";
const NOW = 1_800_000_000;
const HOUR = 3_600;
const DAY = 86_400;
const iso = (s: number) => new Date(s * 1000).toISOString();

type Purchase = Record<string, unknown>;
interface Sub { id: string; status: string; created: number; product: string; customer: string; ends?: boolean; next?: number; start?: number; end?: number; ended?: number; trialEnd?: number; unpaid?: boolean; priceProduct?: string }

let d1: ReturnType<typeof testD1>;
let env: BillingEnv;
let now: number;
/** Milliseconds, moving on a little at every look. */
let ticks: number;
let waited: number[];
/** Time only passes on the test's own clock. */
const wait = async (ms: number) => {
  waited.push(ms);
  ticks += ms;
  await new Promise((done) => setTimeout(done, 1));
};
let userId: string;
let token: string;
/** RevenueCat and Stripe, played by the test. */
let rc: { customers: Map<string, Record<string, Purchase>>; posted: { user: string; subscription: string }[]; down: boolean; receiptsDown: boolean; /** What it answers to a purchase while it is working on another request. */ busy: (() => Response | null); deleted: string[]; onPost: (user: string) => Promise<void> | void; onRead: (user: string) => Promise<void> | void; stripeName: string };
let stripe: { subs: Sub[]; sessions: Record<string, unknown>[]; expired: string[]; calls: { method: string; path: string; form: URLSearchParams; headers: Headers }[]; customers: number; gone: Set<string>; down: boolean; archived: boolean; portalFixed?: boolean; portal: { browser_binding: { enabled: boolean }; invoice_history: { enabled: boolean } }; onExpire: () => Promise<void> | void };

/** What Stripe has as invoices and finished checkouts, and what was sent and given back. */
let invoices: { id: string; subscription: string; amount_paid: number; currency: string; created: number }[];
let buyer: { email: string | null; country: string };
/** Stripe hasn't finished the checkout yet. */
let checkoutOpen: boolean;
/** How an unfinished first payment stands at the bank. */
let firstPayment: string;
let refunds: string[];
/** Given back on every payment by somebody else. */
let givenBack: number;
/** Stripe cancels, and its answer is lost. */
let answerLost: boolean;
let refundsDown: boolean;
let cancelsDown: boolean;
/** The subscription whose invoices can't be read. */
let invoicesDown: string | null;
let mails: { to: string[]; subject: string; text: string }[];
let mailDown: boolean;
/** When their Vacation Price Tracker plan ends, where that includes Pro. */
let planThere: number;
let prices: BillingDeps["prices"];
/** The visitor's country, from Cloudflare. */
let country: string;
const AMOUNTS: Record<string, Record<string, number>> = { pinpoints_monthly: { usd: 199, eur: 249, gbp: 199, czk: 4900, dkk: 1900, huf: 99900, pln: 999, ron: 999, sek: 2900 }, pinpoints_yearly: { usd: 1999, eur: 2299, gbp: 1999, czk: 49900, dkk: 17900, huf: 899000, pln: 9999, ron: 9999, sek: 24900 } };

const paid = (over: Purchase = {}): Purchase => ({
  store: "stripe", is_sandbox: true, period_type: "normal", purchase_date: iso(now - DAY), expires_date: iso(now + 29 * DAY),
  billing_issues_detected_at: null, unsubscribe_detected_at: null, refunded_at: null, ...over,
});

/**
 * Stripe's side of the purchases that a test gave RevenueCat, unless it says otherwise in `stripe.subs`.
 * RevenueCat's dates fill in whatever that leaves out.
 */
function history(customer: string): object[] {
  const { id } = d1.sqlite.prepare("SELECT id FROM users WHERE stripe_customer = ?").get(customer) as { id: string };
  const at = (date: unknown) => (date ? Date.parse(date as string) / 1000 : null);
  const sold = Object.entries(rc.customers.get(id) ?? {}).filter(([, p]) => p.store === "stripe").map(([key, p]) => {
    const [start, end, failed, off] = [at(p.purchase_date)!, at(p.expires_date)!, at(p.billing_issues_detected_at), at(p.unsubscribe_detected_at)];
    const status = failed ? "past_due" : off && end <= now ? "canceled" : p.period_type === "trial" ? "trialing" : "active";
    return { product: key.split(" ")[1]!, status, start: failed ? end : start, end, ends: !!off, off, ended: end, created: at(p.original_purchase_date) ?? start - 60 };
  });
  const mine = stripe.subs.filter((s) => s.customer === customer);
  const all = [...(mine.length ? [] : sold).map((p) => ({ id: "sub_rc", customer, trialEnd: undefined, unpaid: undefined, ...p })),
    ...mine.map((s) => ({ ...sold.find((p) => p.product === s.product), ...s }))];
  return all.map((s) => ({
    id: s.id, status: s.status, created: s.created, cancel_at_period_end: s.ends ?? false, canceled_at: "off" in s ? s.off : null, trial_end: s.trialEnd ?? null,
    ended_at: s.status === "canceled" ? s.ended ?? now : null, cancellation_details: { reason: s.unpaid ? "payment_failed" : null },
    items: { data: [{ current_period_start: s.start ?? s.created, current_period_end: s.end ?? s.created + 30 * DAY, price: { id: "price_x", product: "priceProduct" in s ? s.priceProduct : "prod_pinpoints_monthly", lookup_key: s.product || null } }] },
  }));
}

const fakeFetch = (async (input: string, init: RequestInit = {}) => {
  const url = new URL(String(input));
  const method = init.method ?? "GET";
  const headers = new Headers(init.headers);
  const path = url.pathname.replace("/v1", "");
  if (url.hostname === "api.revenuecat.com") {
    if (rc.down) return new Response("", { status: 503 });
    if (path === "/receipts" && rc.receiptsDown) return new Response("", { status: 503 });
    if (path === "/receipts") {
      expect(headers.get("x-platform")).toBe("stripe");
      expect(headers.get("authorization")).toBe("Bearer strp_public");
      const refused = rc.busy();
      if (refused) return refused;
      const { app_user_id, fetch_token } = JSON.parse(String(init.body)) as { app_user_id: string; fetch_token: string };
      rc.posted.push({ user: app_user_id, subscription: fetch_token });
      await rc.onPost(app_user_id);
      return Response.json({});
    }
    const id = decodeURIComponent(path.replace("/subscribers/", ""));
    if (method === "DELETE") {
      rc.deleted.push(id);
      return Response.json({});
    }
    // Apple's purchases go by our product id, and Stripe's by an id that Stripe made up.
    const subscriptions = Object.fromEntries(Object.entries(rc.customers.get(id) ?? {}).map(([key, p]) => [p.store === "stripe" ? `${rc.stripeName}_${key.split(" ")[1]}` : key.split(" ")[1]!, p]));
    await rc.onRead(id);
    return Response.json({ subscriber: { subscriptions } });
  }
  if (url.hostname === "api.resend.com") {
    if (mailDown) return new Response("", { status: 500 });
    mails.push(JSON.parse(String(init.body)));
    return Response.json({});
  }
  if (url.hostname === "vacation-price-tracker.ethanasm.me") {
    return Response.json({ active: planThere > now, access_until: planThere > now ? planThere : null, in_renewal_buffer: false, checked_at: now });
  }
  expect(url.hostname).toBe("api.stripe.com");
  expect(headers.get("authorization")).toBe(`Bearer ${env.STRIPE_SECRET_KEY}`);
  if (stripe.down) return Response.json({ error: { type: "api_error" } }, { status: 500 });
  const form = method === "GET" ? url.searchParams : new URLSearchParams(String(init.body ?? ""));
  stripe.calls.push({ method, path, form, headers });
  if (method === "POST" && path === "/customers") return Response.json({ id: `cus_${++stripe.customers}` });
  if (path.startsWith("/customers/")) {
    const id = path.slice(11);
    return Response.json(stripe.gone.has(id) ? { id, deleted: true } : { id });
  }
  if (path === "/prices") {
    const keys = [...form].filter(([k]) => k.startsWith("lookup_keys[")).map(([, key]) => key);
    // Archived prices come only when asked for.
    if ((form.get("active") ?? "true") === String(stripe.archived)) return Response.json({ data: [] });
    return Response.json({ data: keys.map((key) => ({ id: `price_${key}`, product: `prod_${key}`, lookup_key: key, currency: "usd", unit_amount: AMOUNTS[key]!.usd,
      ...(form.get("expand[0]") === "data.currency_options" ? { currency_options: Object.fromEntries(Object.entries(AMOUNTS[key]!).map(([c, unit_amount]) => [c, { unit_amount, tax_behavior: c === "usd" ? "exclusive" : "inclusive" }])) } : {}) })) });
  }
  if (path === "/subscriptions" && stripe.gone.has(form.get("customer")!)) return Response.json({ error: { code: "resource_missing" } }, { status: 400 });
  if (path === "/subscriptions" && form.get("status") === "all") return Response.json({ data: history(form.get("customer")!) });
  if (path === "/subscriptions") {
    return Response.json({ data: stripe.subs.filter((s) => s.customer === form.get("customer") && s.status !== "canceled")
      .map((s) => ({ id: s.id, status: s.status, created: s.created, cancel_at_period_end: s.ends ?? false, currency: invoices.find((i) => i.subscription === s.id)?.currency ?? (buyer.country === "US" ? "usd" : "eur"), items: { data: [{ current_period_end: s.next, price: { lookup_key: s.product } }] } })) });
  }
  if (path === "/invoices" && form.get("subscription") === invoicesDown) return Response.json({ error: { type: "api_error" } }, { status: 500 });
  if (path === "/invoices" && !form.has("status")) return Response.json({ data: [{ id: "in_first" }] });
  if (path === "/invoices") return Response.json({ data: invoices.filter((i) => i.subscription === form.get("subscription") && form.get("status") === "paid")
    .map((i) => ({ ...i, lines: { data: [{ amount: i.amount_paid, period: { start: i.created } }] } })) });
  if (path === "/invoice_payments" && form.get("invoice") === "in_first") {
    expect(form.get("expand[0]")).toBe("data.payment.payment_intent");
    return Response.json({ data: [{ payment: { type: "payment_intent", payment_intent: { id: "pi_first", status: firstPayment } } }] });
  }
  if (path === "/invoice_payments") {
    expect(form.get("expand[0]")).toBe("data.payment.payment_intent.latest_charge");
    const id = `pi_${form.get("invoice")!}`;
    const amount = invoices.find((i) => i.id === form.get("invoice"))!.amount_paid;
    return Response.json({ data: [{ payment: { type: "payment_intent", payment_intent: { id, latest_charge: { amount_captured: amount, amount_refunded: refunds.includes(id) ? amount : givenBack } } } }] });
  }
  if (path === "/refunds") {
    if (refundsDown) return Response.json({ error: { type: "api_error" } }, { status: 500 });
    if (refunds.includes(form.get("payment_intent")!)) return Response.json({ error: { code: "charge_already_refunded" } }, { status: 400 });
    refunds.push(form.get("payment_intent")!);
    return Response.json({});
  }
  if (path === "/checkout/sessions" && method === "GET" && form.get("status") === "complete") return Response.json({ data: [{ id: "cs_done", customer_details: { email: buyer.email, address: { country: buyer.country } } }] });
  if (path.startsWith("/subscriptions/")) {
    const sub = stripe.subs.find((s) => s.id === path.slice(15) && s.status !== "canceled");
    if (!sub) return Response.json({ error: { code: "resource_missing" } }, { status: 404 });
    if (form.has("expand[0]")) {
      expect(form.get("expand[0]")).toBe("items.data.price.currency_options");
      const currency_options = Object.fromEntries(Object.entries(AMOUNTS[sub.product]!).map(([c, unit_amount]) => [c, { unit_amount }]));
      return Response.json({ id: sub.id, currency: buyer.country === "US" ? "usd" : buyer.country === "GB" ? "gbp" : "eur", items: { data: [{ current_period_end: sub.next, price: { lookup_key: sub.product, currency: "usd", unit_amount: 1999, currency_options } }] } });
    }
    if (method === "GET") return Response.json({ id: sub.id, status: sub.status, created: sub.created, items: { data: [{ price: { lookup_key: sub.product } }] } });
    if (cancelsDown) return Response.json({ error: { type: "api_error" } }, { status: 500 });
    sub.status = "canceled";
    if (answerLost) throw new Error("connection lost");
    return Response.json({});
  }
  if (path.endsWith("/expire")) {
    await stripe.onExpire();
    stripe.expired.push(path.split("/")[3]!);
    return Response.json({});
  }
  if (path === "/checkout/sessions" && method === "GET" && form.has("subscription")) {
    return Response.json({ data: [{ id: "cs_done", status: checkoutOpen ? "open" : "complete", subscription: form.get("subscription"), customer_details: checkoutOpen ? null : { email: buyer.email, address: { country: buyer.country, line1: "1 Main Street" } } }] });
  }
  if (path === "/checkout/sessions" && method === "GET") return Response.json({ data: stripe.sessions.filter((s) => s.status === "open") });
  if (path === "/checkout/sessions") return Response.json({ id: "cs_test_new", url: "https://checkout.stripe.com/c/new", status: "open" });
  if (path.startsWith("/billing_portal/configurations/")) {
    if (method === "POST" && stripe.portalFixed) return Response.json({ error: { type: "invalid_request_error" } }, { status: 403 });
    if (method === "POST") for (const name of ["browser_binding", "invoice_history"] as const) stripe.portal[name].enabled = form.get(`features[${name}][enabled]`) === "true";
    return Response.json({ features: stripe.portal });
  }
  if (path === "/billing_portal/sessions") return Response.json({ url: "https://billing.stripe.com/p/1" });
  const session = stripe.sessions.find((s) => path === `/checkout/sessions/${s.id as string}`);
  return session ? Response.json(session) : Response.json({ error: { code: "resource_missing" } }, { status: 404 });
}) as unknown as typeof fetch;

async function send(path: string, init: RequestInit = {}, cookies = `__Host-pp-session=${token}`): Promise<Response> {
  const headers = new Headers(init.headers);
  if (cookies) headers.set("cookie", cookies);
  headers.set("cf-ipcountry", country);
  const request = new Request(`${ORIGIN}${path}`, { ...init, headers });
  const deps = { fetch: fakeFetch, now: () => now, clock: () => now * 1000 + ticks++, wait, prices };
  const res = (await handleAccounts(request, env, { ...deps, ...accountHooks(env, deps) })) ?? (await handleBilling(request, env, deps));
  return res ?? new Response("open", { headers: { "x-open": "1" } });
}
/** Checkouts say the price that the page showed. */
const shown = (path: string, body: { plan?: string }) => (path.endsWith("/checkout") ? { currency: "usd", amount: AMOUNTS[`pinpoints_${body.plan ?? ""}`]?.usd } : {});
const post = (path: string, body: object = {}, cookies?: string) => send(path, { method: "POST", body: JSON.stringify({ ...shown(path, body), ...body }), headers: { origin: ORIGIN } }, cookies);
const hasAccess = async () => ((await (await send("/api/account")).json()) as { access: boolean }).access;
const account = async () => (await (await send("/api/account")).json()) as { access: boolean; free: boolean; trialUsed: boolean; canSubscribe: boolean; subscriptions: Record<string, unknown>[] };
/** Asks RevenueCat again now, then says whether the account has access. */
const look = async () => {
  d1.sqlite.exec("UPDATE users SET refresh_at = NULL");
  expect((await post("/api/billing/refresh")).status).toBe(200);
  return hasAccess();
};
const setPurchase = (product: string, p: Purchase, user = userId) => {
  rc.customers.set(user, { ...rc.customers.get(user), [`${p.store as string} ${product}`]: p });
  if (p.store === "stripe") d1.sqlite.prepare("UPDATE users SET stripe_customer = COALESCE(stripe_customer, 'cus_' || id) WHERE id = ?").run(user);
};

async function person(subject: string, provider: "google" | "apple" = "google") {
  const store = new AccountStore(d1.db);
  const made = await store.signIn({ provider, subject, email: null, trustedEmail: null, appleToken: null }, null, now);
  return { id: made.userId, token: await store.startSession(made.userId, now) };
}

async function rcWebhook(event: object, o: { auth?: string; secret?: string; at?: number } = {}) {
  const body = JSON.stringify({ event });
  const at = o.at ?? now;
  const v1 = createHmac("sha256", o.secret ?? "rc-signing").update(`${at}.${body}`).digest("hex");
  return send("/api/billing/webhooks/revenuecat", { method: "POST", body, headers: { authorization: o.auth ?? "rc-auth", "x-revenuecat-webhook-signature": `t=${at},v1=${v1}` } }, "");
}
async function stripeWebhook(event: object, o: { secret?: string; at?: number } = {}) {
  const body = JSON.stringify(event);
  const at = o.at ?? now;
  const v1 = createHmac("sha256", o.secret ?? "whsec_1").update(`${at}.${body}`).digest("hex");
  return send("/api/billing/webhooks/stripe", { method: "POST", body, headers: { "stripe-signature": `t=${at},v1=${"0".repeat(64)},v1=${v1}` } }, "");
}
const bought = (over: Partial<Sub> = {}): Sub => ({ id: "sub_1", status: "trialing", created: now - DAY, product: "pinpoints_monthly", customer: "cus_1", ...over });
/** What Stripe's webhook says about a subscription. */
const news = (over: { type?: string; status?: string; was?: string; metadata?: object } = {}) => ({
  type: `customer.subscription.${over.type ?? "created"}`,
  data: { object: { id: "sub_1", status: over.status ?? "trialing", metadata: { app: "pinpoints", app_user_id: userId, server: SERVER, ...over.metadata } }, ...(over.was && { previous_attributes: { status: over.was } }) },
});
/** A month that was paid for yesterday, with its payment. */
const paidMonth = () => {
  d1.sqlite.prepare("UPDATE users SET stripe_customer = 'cus_1' WHERE id = ?").run(userId);
  stripe.subs = [bought({ status: "active", start: now - DAY, end: now + 29 * DAY })];
  invoices = [{ id: "in_1", subscription: "sub_1", amount_paid: 249, currency: "eur", created: now - DAY }];
  setPurchase("pinpoints_monthly", paid());
};
const session = (over: object = {}) => ({ id: "cs_test_1", status: "complete", subscription: "sub_1", metadata: { app: "pinpoints", app_user_id: userId, server: SERVER }, ...over });

beforeEach(async () => {
  d1 = testD1();
  now = NOW;
  env = {
    BILLING_MODE: "test", TEST_PEOPLE: "*", ACCOUNTS: d1.db, ACCOUNTS_SECRET: "s".repeat(32),
    STRIPE_SECRET_KEY: "rk_test_1", STRIPE_WEBHOOK_SECRET: "whsec_1", STRIPE_PORTAL_CONFIGURATION: "bpc_1", BILLING_SERVER: SERVER,
    REVENUECAT_SECRET_KEY: "sk_1", REVENUECAT_STRIPE_PUBLIC_KEY: "strp_public", REVENUECAT_WEBHOOK_AUTH: "rc-auth", REVENUECAT_WEBHOOK_SIGNING_SECRET: "rc-signing", RESEND_API_KEY: "re_1", SELL_IN_EUROPE: "on",
  };
  rc = { customers: new Map(), posted: [], down: false, receiptsDown: false, busy: () => null, deleted: [], onPost: () => {}, onRead: () => {}, stripeName: "prod" };
  ticks = 0;
  waited = [];
  invoices = [];
  buyer = { email: "buyer@example.com", country: "DE" };
  checkoutOpen = false;
  firstPayment = "processing";
  refunds = [];
  givenBack = 0;
  answerLost = false;
  refundsDown = false;
  cancelsDown = false;
  invoicesDown = null;
  mails = [];
  mailDown = false;
  planThere = 0;
  prices = new Map();
  country = "US";
  stripe = { subs: [], sessions: [], expired: [], calls: [], customers: 0, gone: new Set(), down: false, archived: false, portal: { browser_binding: { enabled: false }, invoice_history: { enabled: false } }, onExpire: () => {} };
  vi.spyOn(console, "error").mockImplementation(() => {});
  ({ id: userId, token } = await person("g1"));
});
afterEach(() => vi.restoreAllMocks());

describe("switched off", () => {
  it("leaves every payment route alone", async () => {
    for (const mode of [undefined, "", "off"]) {
      env.BILLING_MODE = mode;
      for (const path of ["/", "/api/billing/checkout", "/api/billing/prices", "/api/billing/webhooks/stripe"]) {
        expect((await send(path)).headers.get("x-open"), path).toBe("1");
      }
    }
    expect((await handleBilling(new Request(`${ORIGIN}/api/billing/prices`), {}))).toBeNull();
  });
});

describe("a Vacation Price Tracker plan that includes Pro", () => {
  beforeEach(() => {
    Object.assign(env, { INCLUDED_PRO: "on", PINPOINTS_TOKEN: "t".repeat(32), PINPOINTS_EMAIL_SECRET: "k".repeat(32) });
    d1.sqlite.exec("UPDATE identities SET trusted_email = 'a@gmail.com'");
  });
  it("is never sold here as well", async () => {
    planThere = now + DAY;
    expect(await hasAccess()).toBe(true);
    expect((await post("/api/billing/checkout", { plan: "monthly", trial: true })).status).toBe(409);
    expect(stripe.calls.filter((c) => c.path === "/checkout/sessions")).toEqual([]);
  });
  it("is asked about again before a sale, as it may have begun since", async () => {
    expect(await hasAccess()).toBe(false);
    now += 60;
    planThere = now + DAY;
    expect((await post("/api/billing/checkout", { plan: "monthly", trial: true })).status).toBe(409);
  });
  it("leaves the sale open to everyone else", async () => {
    expect((await post("/api/billing/checkout", { plan: "monthly", trial: true })).status).toBe(200);
  });
});

describe("what RevenueCat says", () => {
  const see = async (p: Purchase, product = "pinpoints_monthly") => {
    rc.customers.delete(userId);
    setPurchase(product, p);
    return look();
  };
  it("counts only this app's products", async () => {
    expect(await see(paid(), "showbook_monthly")).toBe(false);
    expect(await see(paid(), "pinpoints_yearly")).toBe(true);
  });
  it("knows Stripe's purchases by product or price id", async () => {
    for (const name of ["price", "prod"]) {
      rc.stripeName = name;
      expect(await see(paid({ expires_date: iso(now + 60) }))).toBe(true);
    }
    rc.stripeName = "unknown";
    d1.sqlite.exec("DELETE FROM subscriptions");
    // Stripe has nothing of theirs that runs, or its own word would open it.
    stripe.subs = [bought({ status: "canceled", customer: `cus_${userId}` })];
    expect(await see(paid())).toBe(false);
  });
  it("keeps someone who still pays a price that was archived", async () => {
    stripe.archived = true;
    expect(await see(paid())).toBe(true);
  });
  it("keeps an Apple purchase missing from the answer until its own end, and not past it", async () => {
    expect(await see(paid({ store: "app_store", unsubscribe_detected_at: iso(now) }))).toBe(true);
    rc.customers.set(userId, {});
    expect(await look()).toBe(true);
    now += 29 * DAY;
    expect(await look()).toBe(false);
  });
  it("keeps a missing one that lasts longer than another in the same store", async () => {
    await see(paid({ store: "app_store", expires_date: iso(now + 300 * DAY) }), "pinpoints_yearly");
    await see(paid({ store: "app_store" }));
    expect((await account()).subscriptions.map((s) => s.plan)).toEqual(["yearly"]);
  });
  it("counts Apple's test purchases in live, for App Review, and never Stripe's", async () => {
    env.BILLING_MODE = "live";
    env.STRIPE_SECRET_KEY = "rk_live_1";
    // A live key never lists a test purchase.
    stripe.subs = [bought({ status: "canceled", customer: `cus_${userId}` })];
    expect(await see(paid({ store: "stripe" }))).toBe(false);
    stripe.subs = [];
    now += 10;
    expect(await see(paid({ store: "stripe", is_sandbox: false }))).toBe(true);
    d1.sqlite.exec("DELETE FROM subscriptions");
    expect(await see(paid({ store: "app_store" }))).toBe(true);
  });
  it("keeps the real trial for someone who only made Apple's test purchases in live", async () => {
    const used = () => d1.sqlite.prepare("SELECT COUNT(*) AS n FROM used_trials").get();
    env.BILLING_MODE = "live";
    env.STRIPE_SECRET_KEY = "rk_live_1";
    expect(await see(paid({ store: "app_store", period_type: "trial" }))).toBe(true);
    expect(used()).toEqual({ n: 0 });
    expect(await see(paid({ store: "app_store", period_type: "trial", is_sandbox: false }))).toBe(true);
    expect(used()).toEqual({ n: 1 });
  });
  it("keeps a real Apple purchase apart from a test one of the same account", async () => {
    env.BILLING_MODE = "live";
    env.STRIPE_SECRET_KEY = "rk_live_1";
    setPurchase("pinpoints_yearly", paid({ store: "app_store", is_sandbox: false, expires_date: iso(now + 300 * DAY) }));
    setPurchase("pinpoints_monthly", paid({ store: "app_store", expires_date: iso(now + DAY) }));
    expect(await look()).toBe(true);
    now += 2 * DAY;
    expect(await look()).toBe(true);
    expect(d1.sqlite.prepare("SELECT product_id, sandbox FROM subscriptions ORDER BY sandbox").all()).toEqual([{ product_id: "pinpoints_yearly", sandbox: 0 }, { product_id: "pinpoints_monthly", sandbox: 1 }]);
  });
  describe("ten accounts at most are open through Apple's test purchases in live", () => {
    const others = (count: number, startedAt: number, sandbox = 1) => {
      for (let i = 0; i < count; i++) {
        d1.sqlite.exec(`INSERT INTO users (id, created_at) VALUES ('tester ${sandbox} ${i}', ${now})`);
        d1.sqlite.exec(`INSERT INTO subscriptions (user_id, store, sandbox, product_id, is_trial, period_started_at, expires_at, will_renew, checked_at, read_at)
          VALUES ('tester ${sandbox} ${i}', 'app_store', ${sandbox}, 'pinpoints_monthly', 0, ${startedAt}, ${now + DAY}, 1, ${now}, 1)`);
      }
    };
    const test = () => paid({ store: "app_store", purchase_date: iso(now - 60) });
    const live = () => { env.BILLING_MODE = "live"; env.STRIPE_SECRET_KEY = "rk_live_1"; };
    it("and the newest stay, so a reviewer gets in when they buy", async () => {
      live();
      others(30, now - DAY);
      expect(await see(test())).toBe(true);
    });
    it("and an older one gives way, sees no subscription and is in the log", async () => {
      live();
      others(9, now);
      expect(await see(test())).toBe(true);
      d1.sqlite.exec("DELETE FROM users WHERE id LIKE 'tester%'");
      others(10, now);
      expect(await see(test())).toBe(false);
      expect((await account()).subscriptions).toEqual([]);
      expect((await account()).canSubscribe).toBe(true);
      expect(vi.mocked(console.error).mock.calls.flat()).toContain(JSON.stringify({ event: "test_purchases_full" }));
    });
    it("and one that ended makes room, at once unless a renewal is on its way", async () => {
      live();
      others(10, now);
      const change = (set: string) => d1.sqlite.exec(`UPDATE subscriptions SET expires_at = ${now - 60}, ${set} WHERE user_id = 'tester 1 0'`);
      change("will_renew = 1");
      expect(await see(test())).toBe(false);
      change("will_renew = 0");
      expect(await see(test())).toBe(true);
      change(`will_renew = 1, problem_since = ${now - 60}`);
      expect(await see(test())).toBe(true);
    });
    it("and a renewal moves someone to the front", async () => {
      live();
      others(10, now - 30);
      expect(await see(test())).toBe(false);
      expect(await see(paid({ store: "app_store", purchase_date: iso(now) }))).toBe(true);
    });
    it("and one that starts later than now neither opens nor counts", async () => {
      live();
      others(10, now + DAY);
      expect(await see(test())).toBe(true);
      expect(await see(paid({ store: "app_store", purchase_date: iso(now + DAY), expires_date: iso(now + 30 * DAY) }))).toBe(false);
    });
    it("and one whose payment failed doesn't stand in the way of a real one", async () => {
      live();
      expect(await see(paid({ store: "app_store", billing_issues_detected_at: iso(now - 60), expires_date: iso(now - 60) }))).toBe(false);
      expect(await account()).toMatchObject({ canSubscribe: true, subscriptions: [] });
    });
    it("and real purchases neither count nor give way", async () => {
      live();
      others(20, now, 0);
      expect(await see(test())).toBe(true);
      others(20, now);
      expect(await see(test())).toBe(false);
      expect(await see(paid({ store: "app_store", is_sandbox: false, purchase_date: iso(now - 60) }))).toBe(true);
    });
    it("and not on a test server", async () => {
      others(20, now);
      expect(await see(test())).toBe(true);
    });
  });
  it("ends access at a refund", async () => {
    expect(await see(paid({ store: "app_store", refunded_at: iso(now - 60) }))).toBe(false);
  });
  it("ends access when a renewal with Apple fails, whatever grace Apple would give, and keeps the days that were paid for", async () => {
    const failed = { store: "app_store", billing_issues_detected_at: iso(now - 60), grace_period_expires_date: iso(now + 16 * DAY) };
    expect(await see(paid({ ...failed, expires_date: iso(now - 60) }))).toBe(false);
    expect((await account()).subscriptions[0]).toMatchObject({ expiresAt: now - 60, paymentProblem: true, willRenew: true });
    expect((await account()).subscriptions[0]).not.toHaveProperty("graceUntil");
    // Apple tries up to a day early.
    expect(await see(paid({ ...failed, expires_date: iso(now + 60) }))).toBe(true);
    now += 60;
    expect(await hasAccess()).toBe(false);
    // Paid after all.
    expect(await see(paid({ store: "app_store" }))).toBe(true);
    // Apple stops trying after 60 days.
    expect(await see(paid({ ...failed, expires_date: iso(now - 61 * DAY) }))).toBe(false);
    expect((await account()).subscriptions[0]).toMatchObject({ paymentProblem: true, willRenew: false });
  });
  it("keeps an Apple trial to its last day when a card fails during it", async () => {
    const end = now + 14 * DAY;
    const trial = { store: "app_store", period_type: "trial", purchase_date: iso(now) };
    now = end - 12 * HOUR;
    expect(await see(paid({ ...trial, expires_date: iso(end + 14 * DAY), billing_issues_detected_at: iso(now) }))).toBe(true);
    expect((await account()).subscriptions[0]).toMatchObject({ trial: true, expiresAt: end, paymentProblem: true });
    now = end;
    expect(await hasAccess()).toBe(false);
  });
  it("remembers the trial when the plan was switched unnoticed", async () => {
    const end = now + 14 * DAY;
    await see(paid({ period_type: "trial", purchase_date: iso(now), expires_date: iso(end) }));
    now = end + 2 * HOUR;
    expect(await see(paid({ purchase_date: iso(end), expires_date: iso(end + 365 * DAY), billing_issues_detected_at: iso(end + HOUR) }), "pinpoints_yearly")).toBe(false);
  });
  it("gives no grace when the first charge after a trial fails", async () => {
    const end = now + 14 * DAY;
    expect(await see(paid({ period_type: "trial", expires_date: iso(end) }))).toBe(true);
    now = end + 2 * HOUR;
    const failed = paid({ period_type: "normal", expires_date: iso(end + 30 * DAY), billing_issues_detected_at: iso(end + HOUR) });
    expect(await see(failed)).toBe(false);
    expect(await see(failed)).toBe(false);
    // Paid after all.
    expect(await see(paid({ expires_date: iso(end + 30 * DAY) }))).toBe(true);
    expect((await account()).subscriptions[0]).toMatchObject({ trial: false, paymentProblem: false });
  });
  describe("and Stripe knows better", () => {
    /** RevenueCat calls it healthy all along. */
    const healthy = () => setPurchase("pinpoints_monthly", paid({ expires_date: iso(now + 60 * DAY) }));
    const mine = (over: Partial<Sub>) => {
      d1.sqlite.exec("UPDATE users SET stripe_customer = 'cus_1'");
      stripe.subs = [bought({ status: "active", created: now - 60 * DAY, start: now - DAY, end: now + 29 * DAY, ...over })];
    };
    it("ends access when a payment fails, and gives it back when it is paid", async () => {
      const due = now;
      mine({ start: due - 30 * DAY, end: due + DAY });
      healthy();
      expect(await look()).toBe(true);
      now = due + DAY + HOUR;
      mine({ status: "past_due", start: due + DAY, end: due + 31 * DAY });
      for (const store of ["RENEWAL", "TEST"]) expect((await rcWebhook({ type: store, app_user_id: userId })).status).toBe(200);
      expect(await hasAccess()).toBe(false);
      expect((await account()).subscriptions[0]).toMatchObject({ expiresAt: due + DAY, paymentProblem: true, willRenew: true, trial: false });
      now += 3 * DAY;
      mine({ start: due + DAY, end: due + 31 * DAY });
      expect((await stripeWebhook(news({ type: "updated", status: "active", was: "past_due" }))).status).toBe(200);
      expect((await account()).subscriptions[0]).toMatchObject({ expiresAt: due + 31 * DAY, paymentProblem: false });
      expect(await hasAccess()).toBe(true);
    });
    it("counts only one that is active or in its trial", async () => {
      for (const [status, open] of [["active", true], ["trialing", true], ["past_due", false], ["unpaid", false], ["incomplete", false], ["incomplete_expired", false], ["paused", false], ["canceled", false]] as const) {
        d1.sqlite.exec("DELETE FROM subscriptions");
        mine({ status });
        healthy();
        expect(await look(), status).toBe(open);
      }
    });
    it("ends it even when RevenueCat no longer lists it", async () => {
      mine({});
      healthy();
      expect(await look()).toBe(true);
      rc.customers.clear();
      expect(await look()).toBe(true);
      mine({ status: "past_due", start: now - 60 });
      expect(await look()).toBe(false);
    });
    it("ends a trial at its own end when the first payment fails", async () => {
      const end = now + 14 * DAY;
      mine({ status: "trialing", created: now, start: now, end, trialEnd: end });
      healthy();
      expect(await look()).toBe(true);
      now = end + HOUR;
      mine({ status: "past_due", created: end - 14 * DAY, start: end, end: end + 30 * DAY, trialEnd: end });
      expect(await look()).toBe(false);
      expect((await account()).subscriptions[0]).toMatchObject({ trial: true, expiresAt: end, paymentProblem: true });
    });
    it("looks again after the charge, which comes an hour into the new period", async () => {
      mine({ start: now, end: now + 30 * DAY });
      healthy();
      expect(await look()).toBe(true);
      mine({ status: "past_due", start: now, end: now + 30 * DAY });
      now += 2 * HOUR;
      expect(await hasAccess()).toBe(false);
      stripe.calls = [];
      await hasAccess();
      expect(stripe.calls).toEqual([]);
    });
    it("says when Stripe has given up", async () => {
      mine({ status: "canceled", start: now - 14 * DAY, end: now + 16 * DAY, ended: now, unpaid: true });
      healthy();
      expect(await look()).toBe(false);
      expect((await account()).subscriptions[0]).toMatchObject({ expiresAt: now - 14 * DAY, paymentProblem: true, willRenew: false });
    });
    it("follows a switch of plan that RevenueCat hasn't heard of", async () => {
      mine({ product: "pinpoints_yearly", end: now + 364 * DAY });
      healthy();
      expect(await look()).toBe(true);
      expect((await account()).subscriptions[0]).toMatchObject({ plan: "yearly", expiresAt: now + 364 * DAY });
    });
    it("keeps the last answer while Stripe is down", async () => {
      mine({});
      healthy();
      expect(await look()).toBe(true);
      stripe.down = true;
      now += DAY + 1;
      expect(await hasAccess()).toBe(true);
    });
    it("opens nothing that Stripe has never heard of, and says so", async () => {
      healthy();
      stripe.gone.add(d1.sqlite.prepare("SELECT stripe_customer AS c FROM users").get()!.c as string);
      expect(await look()).toBe(false);
      expect(vi.mocked(console.error).mock.calls.flat()).toContain(JSON.stringify({ event: "unknown_to_stripe" }));
    });
    it("knows a plan whose price has lost its name, and says so when it doesn't", async () => {
      mine({ product: "" });
      healthy();
      expect(await look()).toBe(true);
      expect(console.error).not.toHaveBeenCalled();
      mine({ product: "", priceProduct: "prod_other" });
      expect(await look()).toBe(false);
      expect(vi.mocked(console.error).mock.calls.flat()).toContain(JSON.stringify({ event: "unknown_to_stripe" }));
    });
    it("sells again beside one that nobody charges for any more", async () => {
      for (const over of [{ status: "past_due", ends: true }, { status: "unpaid" }, { status: "paused" }, { status: "incomplete" }]) {
        // Declined, with its payment page still there.
        checkoutOpen = over.status === "incomplete";
        d1.sqlite.exec("DELETE FROM subscriptions");
        mine(over);
        healthy();
        expect(await look()).toBe(false);
        expect((await account()).subscriptions.some((s) => s.paymentProblem && s.willRenew), over.status).toBe(false);
        expect((await post("/api/billing/checkout", { plan: "monthly", trial: false })).status, over.status).toBe(200);
        expect(stripe.subs[0]!.status).toBe("canceled");
      }
    });
    it("sells no second subscription while a store is still trying to take the payment", async () => {
      mine({ status: "past_due", start: now - 60 });
      healthy();
      stripe.sessions = [];
      const res = await post("/api/billing/checkout", { plan: "monthly", trial: false });
      expect([res.status, await res.json()]).toEqual([409, { error: "payment failed" }]);
      expect(stripe.subs[0]!.status).toBe("past_due");
      expect((await post("/api/billing/portal")).status).toBe(200);
      // With Apple too, until it is cancelled there.
      stripe.subs = [];
      rc.customers.clear();
      d1.sqlite.exec("DELETE FROM subscriptions");
      const apple = { store: "app_store", expires_date: iso(now - DAY), billing_issues_detected_at: iso(now - DAY) };
      setPurchase("pinpoints_monthly", paid(apple));
      expect((await post("/api/billing/checkout", { plan: "monthly", trial: false })).status).toBe(409);
      setPurchase("pinpoints_monthly", paid({ ...apple, unsubscribe_detected_at: iso(now) }));
      expect((await post("/api/billing/checkout", { plan: "monthly", trial: false })).status).toBe(200);
    });
  });
  it("keeps both stores' subscriptions, and opens while either lasts", async () => {
    setPurchase("pinpoints_monthly", paid());
    setPurchase("pinpoints_yearly", paid({ store: "app_store", expires_date: iso(now + 300 * DAY) }));
    await look();
    expect((await account()).subscriptions.map((s) => [s.store, s.plan])).toEqual([["app_store", "yearly"], ["stripe", "monthly"]]);
  });
  it("keeps the same plan bought in both stores as two", async () => {
    setPurchase("pinpoints_monthly", paid());
    setPurchase("pinpoints_monthly", paid({ store: "app_store" }));
    await look();
    expect((await account()).subscriptions.map((s) => s.store).sort()).toEqual(["app_store", "stripe"]);
    setPurchase("pinpoints_monthly", paid({ store: "app_store", refunded_at: iso(now) }));
    expect(await look()).toBe(true);
  });
  it("takes the longer of two in one store", async () => {
    setPurchase("pinpoints_yearly", paid({ expires_date: iso(now + 300 * DAY) }));
    setPurchase("pinpoints_monthly", paid());
    await look();
    expect((await account()).subscriptions.map((s) => s.plan)).toEqual(["yearly"]);
  });
  it("doesn't let an older answer replace a newer one, however close together", async () => {
    setPurchase("pinpoints_monthly", paid({ expires_date: iso(now - DAY), unsubscribe_detected_at: iso(now - 2 * DAY) }));
    // While the first answer is on its way, the purchase happens and a webhook reads and saves it.
    let first = true;
    rc.onRead = async () => {
      if (!first) return;
      first = false;
      setPurchase("pinpoints_monthly", paid());
      expect((await rcWebhook({ type: "RENEWAL", app_user_id: userId })).status).toBe(200);
    };
    expect(await look()).toBe(true);
  });
  it("saves the answer read last, even from a request that began first", async () => {
    stripe.sessions = [session()];
    stripe.subs = [bought()];
    setPurchase("pinpoints_monthly", paid({ expires_date: iso(now - DAY), unsubscribe_detected_at: iso(now - 2 * DAY) }));
    rc.onPost = async () => {
      now += 1;
      await rcWebhook({ type: "TEST", app_user_id: userId });
      now -= 1;
      ticks += 5000;
      setPurchase("pinpoints_monthly", paid());
    };
    expect((await send("/api/billing/return?session_id=cs_test_1")).headers.get("location")).toBe("/account?subscribe=done");
  });
  it("lets nobody ask in a loop", async () => {
    let reads = 0;
    rc.onRead = () => void reads++;
    for (let i = 0; i < 5; i++) expect((await post("/api/billing/refresh")).status).toBe(200);
    expect(reads).toBe(1);
  });
});

describe("keeping up without being told", () => {
  beforeEach(async () => {
    setPurchase("pinpoints_monthly", paid({ expires_date: iso(now + DAY / 2) }));
    await look();
  });
  it("asks again once the period has ended", async () => {
    setPurchase("pinpoints_monthly", paid({ expires_date: iso(now + 30 * DAY) }));
    now += DAY / 2 + 1;
    expect(await hasAccess()).toBe(true);
    now += 20 * DAY;
    expect(await hasAccess()).toBe(true);
  });
  it("notices a subscription that ended early within a day", async () => {
    paidMonth();
    await look();
    setPurchase("pinpoints_monthly", paid({ refunded_at: iso(now + 60) }));
    refunds = ["pi_in_1"];
    now += DAY + 1;
    expect(await hasAccess()).toBe(false);
  });
  it("allows a day for a renewal to arrive, and none once cancelled", async () => {
    now += DAY / 2 + 23 * HOUR;
    expect(await hasAccess()).toBe(true);
    now += 2 * HOUR;
    expect(await hasAccess()).toBe(false);
    setPurchase("pinpoints_monthly", paid({ expires_date: iso(now - 60), unsubscribe_detected_at: iso(now - DAY) }));
    await look();
    expect(await hasAccess()).toBe(false);
  });
  it("keeps a subscriber in for a day when RevenueCat is down", async () => {
    rc.down = true;
    now += DAY / 2 + 23 * HOUR;
    expect(await hasAccess()).toBe(true);
    now += 2 * HOUR;
    expect(await hasAccess()).toBe(false);
  });
});

describe("paying on the website", () => {
  const created = () => stripe.calls.find((c) => c.method === "POST" && c.path === "/checkout/sessions");
  it("opens a checkout with the settings the four apps share", async () => {
    const res = await post("/api/billing/checkout", { plan: "yearly" });
    expect(await res.json()).toEqual({ url: "https://checkout.stripe.com/c/new" });
    expect(created()!.headers.get("stripe-version")).toBe("2026-12-16.endive");
    expect(Object.fromEntries(created()!.form)).toMatchObject({
      mode: "subscription", "managed_payments[enabled]": "true", "line_items[0][price]": "price_pinpoints_yearly", "line_items[0][quantity]": "1",
      customer: "cus_1", client_reference_id: userId, payment_method_collection: "always", "subscription_data[trial_period_days]": "14",
      "metadata[app]": "pinpoints", "metadata[app_user_id]": userId, "metadata[server]": SERVER, "subscription_data[metadata][server]": SERVER, "subscription_data[metadata][app]": "pinpoints", "subscription_data[metadata][app_user_id]": userId,
      success_url: `${SERVER}/api/billing/return?session_id={CHECKOUT_SESSION_ID}`,
    });
    await post("/api/billing/checkout", { plan: "monthly" });
    expect(stripe.customers).toBe(1);
  });
  it("won't open a page that charges today for someone told the first days are free", async () => {
    expect((await post("/api/billing/checkout", { plan: "monthly", trial: true })).status).toBe(200);
    setPurchase("pinpoints_monthly", paid({ store: "app_store", period_type: "trial", expires_date: iso(now + 60), unsubscribe_detected_at: iso(now) }));
    await post("/api/billing/refresh");
    now += 120;
    stripe.calls.length = 0;
    expect((await post("/api/billing/checkout", { plan: "monthly", trial: true })).status).toBe(409);
    expect(created()).toBeUndefined();
    expect((await post("/api/billing/checkout", { plan: "monthly", trial: false })).status).toBe(200);
  });
  it("refuses someone who already has access, even when only RevenueCat knows", async () => {
    setPurchase("pinpoints_monthly", paid({ store: "app_store" }));
    expect((await post("/api/billing/checkout", { plan: "monthly" })).status).toBe(409);
    expect(created()).toBeUndefined();
  });
  it("needs a real plan, a session and our own page", async () => {
    expect((await post("/api/billing/checkout", { plan: "free" })).status).toBe(400);
    expect((await post("/api/billing/checkout", { plan: "monthly" }, "")).status).toBe(401);
    // The app's session is no session here: it can be had without being invited.
    const fromApp = await new AccountStore(d1.db).startSession(userId, now, APP_TOKEN);
    expect((await post("/api/billing/checkout", { plan: "monthly" }, `__Host-pp-session=${fromApp}`)).status).toBe(401);
    expect((await send("/api/billing/checkout", { method: "POST", body: "{}", headers: { origin: "https://x.example" } })).status).toBe(403);
    expect((await send("/api/billing/checkout")).status).toBe(404);
  });
  it("opens one payment page at a time", async () => {
    const both = await Promise.all([post("/api/billing/checkout", { plan: "monthly" }), post("/api/billing/checkout", { plan: "yearly" })]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 429]);
    expect(stripe.calls.filter((c) => c.method === "POST" && c.path === "/checkout/sessions")).toHaveLength(1);
    expect((await post("/api/billing/checkout", { plan: "yearly" })).status).toBe(200);
  });
  it("lets go of its turn after a failure", async () => {
    stripe.down = true;
    expect((await post("/api/billing/checkout", { plan: "monthly" })).status).toBe(503);
    stripe.down = false;
    expect((await post("/api/billing/checkout", { plan: "monthly" })).status).toBe(200);
  });
  it("closes the other payment pages once one is paid", async () => {
    await post("/api/billing/checkout", { plan: "monthly" });
    stripe.sessions = [session(), { id: "cs_test_other", status: "open" }];
    // Even while RevenueCat is slow to list what was paid.
    stripe.subs = [bought()];
    await send("/api/billing/return?session_id=cs_test_1");
    expect(stripe.expired).toEqual(["cs_test_other"]);
  });
  it("closes other open payment pages, and ends a subscription that nobody charges for any more", async () => {
    for (const status of ["incomplete", "unpaid", "paused"]) {
      checkoutOpen = status === "incomplete";
      await post("/api/billing/checkout", { plan: "monthly" });
      stripe.expired = [];
      stripe.sessions = [{ id: "cs_test_old", status: "open" }];
      stripe.subs = [{ id: "sub_old", status, created: now, product: "pinpoints_monthly", customer: "cus_1" }];
      expect((await post("/api/billing/checkout", { plan: "monthly" })).status).toBe(200);
      expect(stripe.expired).toEqual(["cs_test_old"]);
      expect(stripe.subs[0]!.status).toBe("canceled");
    }
  });
  it("says that a payment is on its way, and sells nothing beside it", async () => {
    const pending = async () => (await (await post("/api/billing/refresh")).json()) as object;
    expect(await pending()).toEqual({ access: false, pending: false });
    expect(await account()).not.toHaveProperty("beenToPay");
    await post("/api/billing/checkout", { plan: "monthly" });
    // So that any browser asks first from now on.
    expect(await account()).toMatchObject({ access: false, beenToPay: true });
    now += 10;
    // The payment page is open, or it was declined there.
    expect(await pending()).toEqual({ access: false, pending: false });
    stripe.subs = [{ id: "sub_new", status: "incomplete", created: now, product: "pinpoints_monthly", customer: "cus_1" }];
    checkoutOpen = true;
    now += 10;
    expect(await pending()).toEqual({ access: false, pending: false });
    checkoutOpen = false;
    now += 10;
    expect(await pending()).toEqual({ access: false, pending: true });
    // Asked again at once: Stripe isn't.
    stripe.calls = [];
    expect(await pending()).toEqual({ access: false, later: true });
    expect(stripe.calls).toEqual([]);
    expect((await post("/api/billing/checkout", { plan: "monthly" })).status).toBe(409);
    expect(stripe.subs[0]!.status).toBe("incomplete");
    // It went through, or Stripe gave up on it.
    stripe.subs[0]!.status = "incomplete_expired";
    now += 10;
    expect(await pending()).toEqual({ access: false, pending: false });
    stripe.down = true;
    now += 10;
    expect((await post("/api/billing/refresh")).status).toBe(503);
  });
  it("sells again once the bank declined a payment whose page was finished", async () => {
    await post("/api/billing/checkout", { plan: "monthly" });
    stripe.subs = [{ id: "sub_new", status: "incomplete", created: now, product: "pinpoints_monthly", customer: "cus_1" }];
    firstPayment = "requires_payment_method";
    expect(await (await post("/api/billing/refresh")).json()).toEqual({ access: false, pending: false });
    expect((await post("/api/billing/checkout", { plan: "monthly" })).status).toBe(200);
    expect(stripe.subs[0]!.status).toBe("canceled");
  });
  it("opens a purchase we never heard about when someone checks it", async () => {
    await post("/api/billing/checkout", { plan: "monthly" });
    stripe.subs = [bought()];
    // RevenueCat doesn't take it now. Stripe's word is enough.
    rc.onPost = () => { throw new Error("down"); };
    expect(await (await post("/api/billing/refresh")).json()).toEqual({ access: true });
    expect(await hasAccess()).toBe(true);
  });
  it("finishes a purchase we never heard about instead of selling a second", async () => {
    await post("/api/billing/checkout", { plan: "monthly" });
    stripe.calls = [];
    stripe.subs = [bought()];
    rc.onPost = () => setPurchase("pinpoints_monthly", paid({ period_type: "trial" }));
    expect((await post("/api/billing/checkout", { plan: "monthly" })).status).toBe(409);
    expect(created()).toBeUndefined();
    expect(await hasAccess()).toBe(true);
  });
  it("makes a new customer when Stripe has deleted the old one", async () => {
    await post("/api/billing/checkout", { plan: "monthly" });
    stripe.gone.add("cus_1");
    stripe.calls = [];
    await post("/api/billing/checkout", { plan: "monthly" });
    expect(created()!.form.get("customer")).toBe("cus_2");
    expect(stripe.calls.find((c) => c.method === "POST" && c.path === "/customers")!.headers.get("idempotency-key")).toContain("cus_1");
  });
  it("opens the app when someone comes back from paying", async () => {
    stripe.sessions = [session()];
    stripe.subs = [bought()];
    rc.onPost = () => setPurchase("pinpoints_monthly", paid({ period_type: "trial" }));
    const res = await send("/api/billing/return?session_id=cs_test_1");
    expect([res.status, res.headers.get("location")]).toEqual([303, "/account?subscribe=done"]);
    expect(rc.posted).toEqual([{ user: userId, subscription: "sub_1" }]);
    expect(await hasAccess()).toBe(true);
  });
  it("does nothing on return for an unpaid, foreign or someone else's checkout", async () => {
    for (const s of [session({ status: "open" }), session({ metadata: { app: "showbook", app_user_id: userId, server: SERVER } }), session({ metadata: { app: "pinpoints", app_user_id: "someone", server: SERVER } })]) {
      stripe.sessions = [s];
      expect((await send("/api/billing/return?session_id=cs_test_1")).headers.get("location")).toBe("/account?subscribe=checking");
    }
    expect((await send("/api/billing/return?session_id=../customers/cus_1")).headers.get("location")).toBe("/account?subscribe=checking");
    stripe.down = true;
    expect((await send("/api/billing/return?session_id=cs_test_1")).headers.get("location")).toBe("/account?subscribe=checking");
    expect(rc.posted).toEqual([]);
  });
  it("opens the billing page only for someone with one", async () => {
    expect((await post("/api/billing/portal")).status).toBe(404);
    await post("/api/billing/checkout", { plan: "monthly" });
    expect(await (await post("/api/billing/portal")).json()).toEqual({ url: "https://billing.stripe.com/p/1" });
    expect(stripe.calls.at(-1)!.form.get("configuration")).toBe("bpc_1");
  });
  it("sells nothing until Stripe is set up", async () => {
    env.STRIPE_PORTAL_CONFIGURATION = undefined;
    expect((await account()).canSubscribe).toBe(false);
    expect((await post("/api/billing/checkout", { plan: "monthly" })).status).toBe(503);
  });
});

describe("free trials", () => {
  const trialOffered = async () => {
    stripe.calls = [];
    await post("/api/billing/checkout", { plan: "monthly" });
    return stripe.calls.find((c) => c.method === "POST" && c.path === "/checkout/sessions")!.form.has("subscription_data[trial_period_days]");
  };
  const hadTrial = async () => {
    setPurchase("pinpoints_monthly", paid({ store: "app_store", period_type: "trial", expires_date: iso(now + 60), unsubscribe_detected_at: iso(now) }));
    await look();
    now += 120;
  };
  it("come once, whichever store it was", async () => {
    expect(await trialOffered()).toBe(true);
    await hadTrial();
    expect((await account()).trialUsed).toBe(true);
    expect(await trialOffered()).toBe(false);
  });
  it("stay used after the account is deleted, for every sign-in it had", async () => {
    await hadTrial();
    d1.sqlite.prepare("INSERT INTO identities (provider, subject, user_id, created_at) VALUES ('apple', 'a1', ?, ?)").run(userId, now);
    expect((await send("/api/account", { method: "DELETE", headers: { origin: ORIGIN } })).status).toBe(200);
    ({ id: userId, token } = await person("a1", "apple"));
    expect(await trialOffered()).toBe(false);
    ({ id: userId, token } = await person("g1"));
    expect(await trialOffered()).toBe(false);
    ({ id: userId, token } = await person("g2"));
    expect(await trialOffered()).toBe(true);
    const kept = JSON.stringify(d1.sqlite.prepare("SELECT * FROM used_trials").all());
    expect(kept).not.toMatch(/g1|a1/);
  });
});

describe("webhooks", () => {
  it("reads both accounts when a purchase moves, and ignores ids that aren't accounts", async () => {
    const other = await person("g2");
    setPurchase("pinpoints_monthly", paid({ store: "app_store" }));
    await rcWebhook({ type: "INITIAL_PURCHASE", app_user_id: userId });
    expect(await hasAccess()).toBe(true);
    rc.customers.set(other.id, rc.customers.get(userId)!);
    rc.customers.set(userId, {});
    expect((await rcWebhook({ type: "TRANSFER", transferred_from: [userId, "$RCAnonymousID:1"], transferred_to: [other.id] })).status).toBe(200);
    expect(await hasAccess()).toBe(false);
    token = other.token;
    expect(await hasAccess()).toBe(true);
  });
  it("doesn't bring a moved purchase back from an answer read before the move, listed or not", async () => {
    for (const listed of [true, false]) {
      d1.sqlite.exec("DELETE FROM subscriptions");
      setPurchase("pinpoints_yearly", paid({ store: "app_store", expires_date: iso(now + 360 * DAY) }));
      expect(await look()).toBe(true);
      if (!listed) rc.customers.set(userId, {});
      let first = true;
      rc.onRead = async () => {
        if (!first) return;
        first = false;
        rc.customers.set(userId, {});
        await rcWebhook({ type: "TRANSFER", transferred_from: [userId], transferred_to: ["$RCAnonymousID:1"] });
      };
      expect(await look()).toBe(false);
      rc.onRead = () => {};
      expect(await look()).toBe(false);
    }
  });
  it("ends a moved purchase even if someone asks later and is answered first", async () => {
    setPurchase("pinpoints_yearly", paid({ store: "app_store", expires_date: iso(now + 360 * DAY) }));
    expect(await look()).toBe(true);
    rc.customers.set(userId, {});
    let first = true;
    rc.onRead = async () => {
      if (!first) return;
      first = false;
      expect(await look()).toBe(true);
    };
    await rcWebhook({ type: "TRANSFER", transferred_from: [userId], transferred_to: ["$RCAnonymousID:1"] });
    expect(await hasAccess()).toBe(false);
  });
  it("refuses RevenueCat calls that are forged or old, and asks for a repeat when saving failed", async () => {
    const event = { type: "RENEWAL", app_user_id: userId };
    expect((await rcWebhook(event, { auth: "wrong" })).status).toBe(400);
    expect((await rcWebhook(event, { secret: "wrong" })).status).toBe(400);
    expect((await rcWebhook(event, { at: now - 301 })).status).toBe(400);
    rc.down = true;
    expect((await rcWebhook(event)).status).toBe(503);
  });
  it("isn't done with a checkout until RevenueCat lists what it bought", async () => {
    const event = news();
    stripe.subs = [bought({ created: now })];
    expect((await stripeWebhook(event)).status).toBe(503);
    // An earlier purchase of the same plan isn't this one.
    setPurchase("pinpoints_monthly", paid({ purchase_date: iso(now - 90 * DAY), expires_date: iso(now - 60 * DAY), unsubscribe_detected_at: iso(now - 70 * DAY) }));
    expect((await stripeWebhook(event)).status).toBe(503);
    stripe.sessions = [session()];
    expect((await send("/api/billing/return?session_id=cs_test_1")).headers.get("location")).toBe("/account?subscribe=checking");
    setPurchase("pinpoints_monthly", paid({ purchase_date: iso(now) }));
    expect((await stripeWebhook(event)).status).toBe(200);
    // Sent again long after it ended.
    stripe.subs[0]!.status = "canceled";
    rc.customers.clear();
    expect((await stripeWebhook(event)).status).toBe(200);
  });
  it("cancels what was bought when the account goes while it is being saved", async () => {
    stripe.subs = [bought()];
    setPurchase("pinpoints_monthly", paid());
    rc.onRead = () => void d1.sqlite.prepare("DELETE FROM users WHERE id = ?").run(userId);
    expect((await stripeWebhook(news())).status).toBe(200);
    expect(stripe.subs[0]!.status).toBe("canceled");
    // Posting the purchase made this customer again.
    expect(rc.deleted).toEqual([userId]);
  });
  it("leaves the checkouts of other servers in the same sandbox alone", async () => {
    stripe.subs = [bought()];
    for (const server of ["http://ben.localhost:8787", ORIGIN, undefined]) {
      expect((await stripeWebhook(news({ metadata: { app_user_id: "gone", server } }))).status).toBe(200);
    }
    expect(stripe.subs[0]!.status).toBe("trialing");
  });
  it("logs no customer, and nothing that somebody typed", async () => {
    const lines = vi.mocked(console.error).mock.calls;
    d1.sqlite.prepare("UPDATE users SET stripe_customer = 'cus_1'").run();
    stripe.subs = [bought(), bought({ id: "sub_2" })];
    setPurchase("pinpoints_monthly", paid());
    expect((await stripeWebhook(news())).status).toBe(200);
    expect(lines.flat()).toEqual([JSON.stringify({ event: "duplicate_subscription", subscriptions: 2 })]);
    env.STRIPE_SECRET_KEY = "rk_live_1";
    await post("/api/billing/someone@example.com");
    env.ACCOUNTS_SECRET = "short";
    await send("/api/auth/someone@example.com");
    expect(lines.flat().map((l) => JSON.parse(l as string) as object)).toMatchObject([{}, { event: "billing_failed", path: "unmatched" }, { event: "accounts_misconfigured" }]);
    expect(JSON.stringify(lines)).not.toMatch(/example\.com|cus_|sub_/);
  });
  it("keeps a sale to someone who lives where we don't sell, and says so once", async () => {
    const lines = vi.mocked(console.error).mock.calls;
    stripe.subs = [bought()];
    setPurchase("pinpoints_monthly", paid());
    for (const lives of ["US", "FR", "GB"]) {
      buyer.country = lives;
      expect((await stripeWebhook(news())).status).toBe(200);
    }
    buyer.country = "CA";
    stripe.sessions = [session()];
    await send("/api/billing/return?session_id=cs_test_1");
    // A renewal or a change is no new sale.
    await stripeWebhook(news({ type: "updated", status: "active" }));
    await stripeWebhook(news({ type: "updated", status: "active", was: "past_due" }));
    expect(lines).toEqual([]);
    expect((await stripeWebhook(news())).status).toBe(200);
    expect(lines.flat()).toEqual([JSON.stringify({ event: "sold_elsewhere", country: "CA" })]);
    expect(d1.sqlite.prepare("SELECT user_id, subscription, country FROM web_subscriptions").all()).toEqual([{ user_id: userId, subscription: "sub_1", country: "CA" }]);
    // Without a trial it begins as "incomplete".
    await stripeWebhook(news({ status: "incomplete" }));
    expect(lines).toHaveLength(1);
    await stripeWebhook(news({ type: "updated", status: "active", was: "incomplete" }));
    expect(lines).toHaveLength(2);
    expect(await hasAccess()).toBe(true);
    // Stripe can send this before the checkout is finished. It is sent again.
    checkoutOpen = true;
    expect((await stripeWebhook(news())).status).toBe(503);
    expect(await hasAccess()).toBe(true);
    checkoutOpen = false;
    // Undone, so there is nothing to look at.
    lines.length = 0;
    expect((await stripeWebhook(news({ metadata: { app_user_id: "gone" } }))).status).toBe(200);
    expect(stripe.subs[0]!.status).toBe("canceled");
    expect(lines).toEqual([]);
  });
  it("asks RevenueCat nothing while the first payment is on its way, or about an account that is long gone", async () => {
    let asked = 0;
    rc.onRead = () => void asked++;
    stripe.subs = [bought({ status: "incomplete" })];
    expect((await stripeWebhook(news({ status: "incomplete" }))).status).toBe(200);
    stripe.subs = [];
    expect((await stripeWebhook(news({ type: "deleted", status: "canceled", metadata: { app_user_id: "gone" } }))).status).toBe(200);
    expect([asked, rc.posted, rc.deleted]).toEqual([0, [], []]);
  });
  /** What Stripe sends when an invoice of `sub_1` is paid. */
  const invoice = (metadata: object = {}) => ({ type: "invoice.paid", data: { object: { id: "in_1", status: "paid", parent: { subscription_details: { subscription: "sub_1", metadata: { app: "pinpoints", app_user_id: userId, server: SERVER, ...metadata } } } } } });
  const refunded = (customer: string) => ({ type: "charge.refunded", data: { object: { id: "ch_1", status: "succeeded", customer } } });
  it("passes on a paid invoice, and no other app's news", async () => {
    setPurchase("pinpoints_monthly", paid());
    d1.sqlite.exec("UPDATE users SET stripe_customer = 'cus_1'");
    stripe.subs = [bought({ status: "active", start: now, end: now + 30 * DAY })];
    expect((await stripeWebhook(invoice())).status).toBe(200);
    expect(rc.posted).toEqual([{ user: userId, subscription: "sub_1" }]);
    stripe.calls = [];
    for (const other of [invoice({ app: "showbook" }), invoice({ server: ORIGIN }), refunded("cus_9"), { type: "invoice.paid", data: { object: { id: "in_2", status: "paid", parent: null } } }]) expect((await stripeWebhook(other)).status).toBe(200);
    expect([rc.posted.length, stripe.calls]).toEqual([1, []]);
  });
  describe("when money goes back", () => {
    const untold = () => (d1.sqlite.prepare("SELECT COUNT(*) AS n FROM web_subscriptions WHERE untold_at IS NOT NULL").get() as { n: number }).n;
    const busy = (headers = {}) => Response.json({ code: 7638 }, { status: 429, headers });
    beforeEach(async () => {
      paidMonth();
      expect(await look()).toBe(true);
      rc.posted = [];
    });
    it("ends access, then the subscription, then tells RevenueCat", async () => {
      refunds = ["pi_in_1"];
      const seen: unknown[] = [];
      rc.onPost = async () => void seen.push(stripe.subs[0]!.status, await hasAccess());
      expect((await stripeWebhook(refunded("cus_1"))).status).toBe(200);
      expect(seen).toEqual(["canceled", false]);
      expect([rc.posted.length, untold(), await hasAccess()]).toEqual([1, 0, false]);
      expect((await account()).subscriptions[0]).toMatchObject({ expiresAt: now, willRenew: false });
      // Sent again.
      expect((await stripeWebhook(refunded("cus_1"))).status).toBe(200);
      expect(rc.posted).toHaveLength(1);
    });
    it("ends access while RevenueCat is busy every time, and nothing but a new subscription brings it back", async () => {
      const lines = vi.mocked(console.error).mock.calls;
      refunds = ["pi_in_1"];
      rc.busy = busy;
      expect((await stripeWebhook(refunded("cus_1"))).status).toBe(503);
      expect(waited).toEqual([1_000, 3_000]);
      expect(lines.flat().join()).toContain("429 7638");
      expect([await hasAccess(), stripe.subs[0]!.status]).toEqual([false, "canceled"]);
      expect(await look()).toBe(false);
      // RevenueCat still calls it active, and Stripe is late to end it.
      stripe.subs[0]!.status = "active";
      expect((await rcWebhook({ type: "RENEWAL", app_user_id: userId })).status).toBe(200);
      expect(await hasAccess()).toBe(false);
      expect((await stripeWebhook(invoice())).status).toBe(503);
      expect([await hasAccess(), stripe.subs[0]!.status]).toEqual([false, "canceled"]);
      expect(untold()).toBe(1);
      rc.busy = () => null;
      await run();
      expect([rc.posted.length, untold()]).toEqual([1, 0]);
      now += 60;
      stripe.subs.push(bought({ id: "sub_2", status: "active", created: now, start: now, end: now + 30 * DAY }));
      setPurchase("pinpoints_monthly", paid({ purchase_date: iso(now) }));
      const again = news({ status: "active" });
      again.data.object.id = "sub_2";
      expect((await stripeWebhook(again)).status).toBe(200);
      expect(await hasAccess()).toBe(true);
    });
    it("keeps access closed when Stripe can't end it, and ends it later", async () => {
      refunds = ["pi_in_1"];
      cancelsDown = true;
      expect((await stripeWebhook(refunded("cus_1"))).status).toBe(503);
      expect([await hasAccess(), await look(), rc.posted.length]).toEqual([false, false, 0]);
      cancelsDown = false;
      await run();
      expect([stripe.subs[0]!.status, rc.posted.length, untold()]).toEqual(["canceled", 1, 0]);
    });
    it("leaves access alone after part of a payment, or an earlier period's, and says so", async () => {
      const lines = vi.mocked(console.error).mock.calls;
      const alone = async () => {
        lines.length = 0;
        expect((await stripeWebhook(refunded("cus_1"))).status).toBe(200);
        // Even if RevenueCat makes a refund of it.
        setPurchase("pinpoints_monthly", paid({ refunded_at: iso(now) }));
        expect([await look(), stripe.subs[0]!.status, rc.posted]).toEqual([true, "active", []]);
        expect(lines.flat()).toEqual([JSON.stringify({ event: "refund_left_alone" })]);
      };
      givenBack = 100;
      await alone();
      givenBack = 0;
      invoices.push({ ...invoices[0]!, id: "in_0", created: now - 31 * DAY });
      refunds = ["pi_in_0"];
      await alone();
    });
    it("hears of it from RevenueCat too, and leaves other subscriptions alone", async () => {
      stripe.subs.push(bought({ id: "sub_2", status: "active", created: now - DAY, product: "pinpoints_yearly" }));
      refunds = ["pi_in_1"];
      setPurchase("pinpoints_monthly", paid({ refunded_at: iso(now) }));
      expect((await rcWebhook({ type: "CANCELLATION", app_user_id: userId })).status).toBe(200);
      expect(stripe.subs.map((s) => s.status)).toEqual(["canceled", "active"]);
      expect(await hasAccess()).toBe(true);
    });
    it("leaves no customer at RevenueCat when the account goes meanwhile", async () => {
      refunds = ["pi_in_1"];
      rc.onPost = () => void d1.sqlite.exec("DELETE FROM users");
      expect((await stripeWebhook(refunded("cus_1"))).status).toBe(200);
      expect(rc.deleted).toEqual([userId]);
    });
    it("is done with one that RevenueCat won't take", async () => {
      refunds = ["pi_in_1"];
      rc.busy = () => Response.json({ code: 7103 }, { status: 400 });
      expect((await stripeWebhook(refunded("cus_1"))).status).toBe(200);
      expect((await stripeWebhook(news({ type: "deleted", status: "canceled" }))).status).toBe(200);
      expect([await hasAccess(), untold()]).toEqual([false, 0]);
    });
    it("lets one that Stripe can't end hold up nobody else", async () => {
      const add = d1.sqlite.prepare("INSERT INTO web_subscriptions (subscription, user_id, refunded_at, untold_at) VALUES (?, ?, ?, ?)");
      for (const [i, id] of ["sub_1", "sub_2", "sub_3"].entries()) add.run(id, userId, i < 2 ? now : null, i + 1);
      stripe.subs.push(bought({ id: "sub_2" }), bought({ id: "sub_3" }));
      cancelsDown = true;
      await run();
      await run();
      expect(rc.posted.map((p) => p.subscription)).toEqual(["sub_3"]);
    });
    it("sells again at the first try, even if Stripe couldn't end the refunded one", async () => {
      refunds = ["pi_in_1"];
      cancelsDown = true;
      await stripeWebhook(refunded("cus_1"));
      cancelsDown = false;
      expect((await post("/api/billing/checkout", { plan: "monthly" })).status).toBe(200);
      expect(stripe.subs[0]!.status).toBe("canceled");
    });
    it("doesn't close what was bought while it was looking", async () => {
      refunds = ["pi_in_1"];
      const store = BillingStore.prototype;
      const real = store.noteRefund;
      vi.spyOn(store, "noteRefund").mockImplementation(async function (this: BillingStore, ...a) {
        await real.apply(this, a);
        stripe.subs.push(bought({ id: "sub_2", status: "active", created: now, start: now, end: now + 30 * DAY }));
      });
      expect((await stripeWebhook(refunded("cus_1"))).status).toBe(200);
      expect(await hasAccess()).toBe(true);
    });
    it("stays closed when a follow-up that read before the refund saves after it", async () => {
      refunds = ["pi_in_1"];
      cancelsDown = true;
      setPurchase("pinpoints_monthly", paid({ refunded_at: iso(now) }));
      const store = BillingStore.prototype;
      const real = store.noteRefund;
      vi.spyOn(store, "noteRefund").mockImplementation(async function (this: BillingStore, ...a) {
        const [row] = await this.subscriptions(userId);
        const readAt = now * 1000 + ticks++;
        await real.apply(this, a);
        await this.save(userId, { found: [row!], missing: [], moved: [], notices: [] }, now, readAt);
      });
      expect((await rcWebhook({ type: "CANCELLATION", app_user_id: userId })).status).toBe(200);
      expect(await hasAccess()).toBe(false);
    });
    it("tells RevenueCat one thing at a time", async () => {
      let at = 0;
      let most = 0;
      rc.onPost = async () => {
        most = Math.max(most, ++at);
        await new Promise((done) => setTimeout(done, 5));
        at--;
      };
      const answers = await Promise.all([stripeWebhook(news({ type: "updated", status: "active" })), stripeWebhook(invoice())]);
      expect(answers.map((a) => a.status)).toEqual([200, 200]);
      expect([most, rc.posted.length, untold()]).toEqual([1, 2, 0]);
    });
    it("waits as long as a busy RevenueCat asks, but not longer than Stripe would", async () => {
      let times = 1;
      rc.busy = () => (times-- > 0 ? busy({ "retry-after": "5" }) : null);
      expect((await stripeWebhook(invoice())).status).toBe(200);
      expect(waited).toEqual([5_000]);
      waited = [];
      rc.busy = () => busy({ "retry-after": "60" });
      expect((await stripeWebhook(invoice())).status).toBe(503);
      expect(waited).toEqual([]);
      expect(await hasAccess()).toBe(true);
    });
    it("takes over from a request that never finished", async () => {
      d1.sqlite.prepare("INSERT INTO web_subscriptions (subscription, user_id, posting_until) VALUES ('sub_1', ?, ?)").run(userId, now * 1000 + ticks + 4_000);
      expect((await stripeWebhook(invoice())).status).toBe(200);
      expect(rc.posted).toHaveLength(1);
    });
    it("doesn't go on telling RevenueCat what it won't take", async () => {
      rc.busy = () => Response.json({ code: 7103 }, { status: 400 });
      stripe.subs[0]!.status = "canceled";
      expect((await stripeWebhook(news({ type: "deleted", status: "canceled" }))).status).toBe(200);
      expect(untold()).toBe(0);
    });
  });
  it("opens for a first purchase while RevenueCat is busy", async () => {
    paidMonth();
    rc.customers.clear();
    rc.busy = () => new Response("", { status: 429 });
    stripe.sessions = [session()];
    expect((await send("/api/billing/return?session_id=cs_test_1")).headers.get("location")).toBe("/account?subscribe=done");
    expect((await account()).subscriptions).toMatchObject([{ store: "stripe", plan: "monthly", trial: false, expiresAt: now + 29 * DAY, willRenew: true }]);
    // The daily question, while RevenueCat still knows nothing of it.
    now += DAY + 1;
    expect(await hasAccess()).toBe(true);
  });
  it("goes by Stripe alone while RevenueCat is down, and has the news sent again", async () => {
    setPurchase("pinpoints_monthly", paid());
    d1.sqlite.exec("UPDATE users SET stripe_customer = 'cus_1'");
    stripe.subs = [bought({ status: "active", start: now - DAY, end: now + 29 * DAY })];
    expect(await look()).toBe(true);
    rc.down = true;
    stripe.subs = [bought({ status: "past_due", start: now - 60 })];
    expect((await stripeWebhook(news({ type: "updated", status: "past_due" }))).status).toBe(200);
    expect(await hasAccess()).toBe(false);
    stripe.subs = [bought({ status: "active", start: now - 60, end: now + 30 * DAY })];
    expect((await stripeWebhook(invoice())).status).toBe(503);
    expect(await hasAccess()).toBe(true);
  });
  it("tells RevenueCat at once of one that has ended", async () => {
    setPurchase("pinpoints_monthly", paid());
    d1.sqlite.exec("UPDATE users SET stripe_customer = 'cus_1'");
    stripe.subs = [bought({ status: "canceled" })];
    expect((await stripeWebhook(news({ type: "deleted", status: "canceled" }))).status).toBe(200);
    expect(rc.posted).toEqual([{ user: userId, subscription: "sub_1" }]);
    expect(await hasAccess()).toBe(false);
  });
  it("leaves no customer at RevenueCat when the account goes while an ending arrives", async () => {
    stripe.subs = [bought({ status: "canceled" })];
    rc.onPost = () => void d1.sqlite.exec("DELETE FROM users");
    await stripeWebhook(news({ type: "deleted", status: "canceled" }));
    expect(rc.deleted).toEqual([userId]);
  });
  it("doesn't post one whose payment failed, which RevenueCat refuses", async () => {
    setPurchase("pinpoints_monthly", paid());
    d1.sqlite.exec("UPDATE users SET stripe_customer = 'cus_1'");
    stripe.subs = [bought({ status: "past_due", start: now - 60 })];
    expect((await stripeWebhook(news({ type: "updated", status: "past_due" }))).status).toBe(200);
    expect(rc.posted).toEqual([]);
    expect(await hasAccess()).toBe(false);
  });
  it("finishes a Stripe checkout even if the browser never came back, and any number of times", async () => {
    stripe.subs = [bought()];
    rc.onPost = () => setPurchase("pinpoints_monthly", paid());
    const event = news();
    expect((await stripeWebhook(event)).status).toBe(200);
    expect((await stripeWebhook(event)).status).toBe(200);
    expect(await hasAccess()).toBe(true);
    expect((await account()).subscriptions).toHaveLength(1);
  });
  it("accepts and ignores other apps' checkouts and other events", async () => {
    expect((await stripeWebhook(news({ metadata: { app: "showbook" } }))).status).toBe(200);
    expect((await stripeWebhook({ type: "invoice.paid", data: { object: {} } })).status).toBe(200);
    expect(rc.posted).toEqual([]);
  });
  it("refuses Stripe calls that are forged or old, and asks for a repeat when it couldn't finish", async () => {
    const event = news();
    expect((await stripeWebhook(event, { secret: "wrong" })).status).toBe(400);
    expect((await stripeWebhook(event, { at: now - 301 })).status).toBe(400);
    expect((await send("/api/billing/webhooks/stripe", { method: "POST", body: "{}" }, "")).status).toBe(400);
    rc.down = true;
    expect((await stripeWebhook(event)).status).toBe(503);
  });
  it("cancels what was bought for an account deleted in the meantime", async () => {
    stripe.subs = [{ id: "sub_1", status: "trialing", created: now, product: "pinpoints_monthly", customer: "cus_9" }];
    expect((await stripeWebhook(news({ metadata: { app_user_id: "gone" } }))).status).toBe(200);
    expect(stripe.subs[0]!.status).toBe("canceled");
    expect(rc.posted).toEqual([]);
  });
});

describe("deleting an account", () => {
  const remove = () => send("/api/account", { method: "DELETE", headers: { origin: ORIGIN } });
  beforeEach(async () => {
    await post("/api/billing/checkout", { plan: "monthly" });
    stripe.subs = [{ id: "sub_1", status: "active", created: now, product: "pinpoints_monthly", customer: "cus_1" }];
    stripe.sessions = [{ id: "cs_test_open", status: "open" }];
    setPurchase("pinpoints_monthly", paid());
    await look();
  });
  it("cancels with Stripe, closes open payment pages and tells RevenueCat first", async () => {
    expect((await remove()).status).toBe(200);
    expect(stripe.subs[0]!.status).toBe("canceled");
    expect(stripe.expired).toContain("cs_test_open");
    expect(rc.deleted).toEqual([userId, userId]);
    expect(d1.sqlite.prepare("SELECT COUNT(*) AS n FROM subscriptions").get()).toEqual({ n: 0 });
  });
  it("lets no payment page open meanwhile", async () => {
    setPurchase("pinpoints_monthly", paid({ expires_date: iso(now - DAY), unsubscribe_detected_at: iso(now - DAY) }));
    await look();
    const during: number[] = [];
    stripe.onExpire = async () => void during.push((await post("/api/billing/checkout", { plan: "monthly" })).status);
    expect((await remove()).status).toBe(200);
    expect(during).toEqual([429]);
  });
  it("keeps the account when Stripe or RevenueCat can't be told, so it can be tried again", async () => {
    stripe.down = true;
    expect((await remove()).status).toBe(503);
    stripe.down = false;
    rc.down = true;
    expect((await remove()).status).toBe(503);
    expect((await (await send("/api/account")).json())).toMatchObject({ signedIn: true });
    rc.down = false;
    expect((await remove()).status).toBe(200);
  });
  it("leaves no customer at RevenueCat when Stripe's news comes before the account is gone", async () => {
    await post("/api/billing/checkout", { plan: "monthly" });
    stripe.subs = [bought({ status: "active", end: now + 30 * DAY })];
    setPurchase("pinpoints_monthly", paid());
    await look();
    const order: string[] = [];
    const deps = { fetch: fakeFetch, now: () => now, clock: () => now * 1000 + ticks++, wait, prices };
    const hooks = accountHooks(env, deps);
    await hooks.beforeDelete(userId);
    rc.onPost = () => void order.push("made again");
    expect((await stripeWebhook(news({ type: "deleted", status: "canceled" }))).status).toBe(200);
    expect(order).toEqual(["made again"]);
    expect(rc.deleted).toEqual([userId]);
    d1.sqlite.exec("DELETE FROM users");
    rc.down = true;
    await hooks.afterDelete(userId);
    expect(vi.mocked(console.error).mock.calls.flat().join()).toContain("customer_left_behind");
    rc.down = false;
    await hooks.afterDelete(userId);
    expect(rc.deleted).toEqual([userId, userId]);
  });
});

describe("turns at opening a payment page", () => {
  it("leaves a turn alone that someone else has taken since", async () => {
    const store = new BillingStore(d1.db, "s".repeat(32), "test");
    expect(await store.takeTurn(userId, "checkout_at", 60, now)).toBe(true);
    expect(await store.takeTurn(userId, "checkout_at", 60, now + 60)).toBe(true);
    await store.endTurn(userId, "checkout_at", now);
    expect(await store.takeTurn(userId, "checkout_at", 60, now + 61)).toBe(false);
  });
});

describe("prices", () => {
  const seen = async (from: string) => {
    country = from;
    return (await send("/api/billing/prices", {}, "")).json();
  };
  const checkout = () => stripe.calls.find((c) => c.method === "POST" && c.path === "/checkout/sessions");
  it("go by the visitor's country, in Stripe's own amounts", async () => {
    expect(await seen("US")).toEqual({ currency: "usd", taxIncluded: false, monthly: 199, yearly: 1999 });
    expect(await seen("GB")).toEqual({ currency: "gbp", taxIncluded: true, monthly: 199, yearly: 1999 });
    for (const place of ["DE", "BG", "HR"]) expect(await seen(place)).toEqual({ currency: "eur", taxIncluded: true, monthly: 249, yearly: 2299 });
    expect(await seen("RE")).toMatchObject({ currency: "eur" });
    for (const [place, currency, monthly, yearly] of [["CZ", "czk", 4900, 49900], ["DK", "dkk", 1900, 17900], ["HU", "huf", 99900, 899000], ["PL", "pln", 999, 9999], ["RO", "ron", 999, 9999], ["SE", "sek", 2900, 24900]] as const) {
      expect(await seen(place)).toEqual({ currency, taxIncluded: true, monthly, yearly });
      expect((await post("/api/billing/checkout", { plan: "yearly", currency, amount: yearly })).status, place).toBe(200);
      expect(stripe.calls.findLast((c) => c.method === "POST" && c.path === "/checkout/sessions")!.form.get("currency")).toBe(currency);
    }
    // A developer's machine, with no Cloudflare in front.
    expect(await seen("")).toMatchObject({ currency: "usd" });
  });
  it("are for the US alone until Europe is switched on", async () => {
    for (const off of [undefined, "", "off"]) {
      env.SELL_IN_EUROPE = off;
      for (const place of ["DE", "SE", "RE", "GB"]) {
        expect(await seen(place), place).toEqual({ error: "not sold there" });
        expect((await post("/api/billing/checkout", { plan: "monthly", currency: "eur", amount: 249 })).status).toBe(403);
      }
      // No email service is needed.
      env.RESEND_API_KEY = undefined;
      expect(await seen("US")).toMatchObject({ currency: "usd" });
    }
    // Somebody who got past that: no emails are left waiting, and nothing is promised that we can't do.
    paidMonth();
    stripe.subs[0]!.product = "pinpoints_yearly";
    stripe.subs[0]!.ends = true;
    expect((await stripeWebhook(news({ status: "active" }))).status).toBe(503);
    await run();
    expect(d1.sqlite.prepare("SELECT * FROM notices").all()).toEqual([]);
    expect(await (await send("/api/billing/withdrawal")).json()).toEqual({ until: null });
  });
  it("aren't shown or charged where the website doesn't sell", async () => {
    for (const place of ["AU", "NO", "CH", "CA", "XX", "T1"]) {
      expect(await seen(place), place).toEqual({ error: "not sold there" });
      expect((await post("/api/billing/checkout", { plan: "monthly" })).status, place).toBe(403);
    }
    env.BILLING_MODE = "live";
    env.STRIPE_SECRET_KEY = "rk_live_1";
    expect(await seen("")).toEqual({ error: "not sold there" });
    expect(stripe.calls).toEqual([]);
  });
  it("leave someone who already subscribed everything they had, wherever they are", async () => {
    d1.sqlite.prepare("UPDATE users SET stripe_customer = 'cus_1' WHERE id = ?").run(userId);
    stripe.subs = [bought()];
    setPurchase("pinpoints_monthly", paid());
    await look();
    country = "AU";
    expect(await hasAccess()).toBe(true);
    expect((await post("/api/billing/portal")).status).toBe(200);
    expect((await post("/api/billing/withdrawal")).status).toBe(200);
  });
  it("wait in the EU and UK until we can send the emails that go with them", async () => {
    env.RESEND_API_KEY = undefined;
    for (const place of ["GB", "DE"]) {
      expect(await seen(place)).toEqual({ error: "not for sale here" });
      expect((await post("/api/billing/checkout", { plan: "monthly" })).status).toBe(503);
    }
    expect(await seen("US")).toMatchObject({ currency: "usd" });
  });
  it("are read again before anyone is charged", async () => {
    await seen("US");
    const was = AMOUNTS.pinpoints_monthly!.usd!;
    AMOUNTS.pinpoints_monthly!.usd = 299;
    const { status } = await post("/api/billing/checkout", { plan: "monthly", currency: "usd", amount: 199 });
    AMOUNTS.pinpoints_monthly!.usd = was;
    expect(status).toBe(409);
    expect(checkout()).toBeUndefined();
  });
  it("are asked for once in ten minutes", async () => {
    await seen("US");
    await seen("US");
    expect(stripe.calls).toHaveLength(1);
    now += 600;
    await seen("US");
    expect(stripe.calls).toHaveLength(2);
  });
  it("charge what the page showed, in the same currency", async () => {
    country = "FR";
    expect((await post("/api/billing/checkout", { plan: "yearly", currency: "eur", amount: 2299 })).status).toBe(200);
    expect(checkout()!.form.get("currency")).toBe("eur");
    stripe.calls = [];
    for (const old of [{ currency: "usd", amount: 1999 }, { currency: "eur", amount: 1499 }, { currency: undefined, amount: undefined }]) {
      expect((await post("/api/billing/checkout", { plan: "yearly", ...old })).status).toBe(409);
    }
    expect(checkout()).toBeUndefined();
    country = "US";
    expect((await post("/api/billing/checkout", { plan: "yearly" })).status).toBe(200);
    expect(checkout()!.form.get("currency")).toBe("usd");
  });
  it("aren't shown in euros without VAT inside", async () => {
    const eur = AMOUNTS.pinpoints_yearly!.eur!;
    delete AMOUNTS.pinpoints_yearly!.eur;
    expect((await (async () => { country = "DE"; return send("/api/billing/prices", {}, ""); })()).status).toBe(503);
    AMOUNTS.pinpoints_yearly!.eur = eur;
  });
});

describe("withdrawing from the contract", () => {
  const offer = async () => (await (await send("/api/billing/withdrawal")).json()) as { until: number | null; refund?: { amount: number; currency: string } | null };
  const subscribed = async (o: Partial<Sub> = {}, p: Purchase = {}) => {
    d1.sqlite.prepare("UPDATE users SET stripe_customer = 'cus_1' WHERE id = ?").run(userId);
    stripe.subs = [bought(o)];
    setPurchase(o.product ?? "pinpoints_monthly", paid(p));
    await look();
  };
  const charge = (paidAt: number, over: object = {}) => ({ id: `in_${invoices.length + 1}`, subscription: "sub_1", amount_paid: 249, currency: "eur", created: paidAt, ...over });

  it("in the trial ends everything at once and gives nothing back, as nothing was paid", async () => {
    await subscribed({}, { period_type: "trial" });
    expect(await offer()).toEqual({ until: now + 14 * DAY, refund: null, subscriptions: 1, unrefunded: 0 });
    expect(await hasAccess()).toBe(true);
    expect(await (await post("/api/billing/withdrawal")).json()).toEqual({ at: now, refund: null, emailed: true });
    expect(stripe.subs[0]!.status).toBe("canceled");
    expect(refunds).toEqual([]);
    // Even though RevenueCat hasn't heard yet.
    expect(await hasAccess()).toBe(false);
    expect((await account()).trialUsed).toBe(true);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: ["buyer@example.com"], subject: "You withdrew from your Pinpoints subscription" });
    expect(mails[0]!.text).toContain("15 January 2027 at 08:00 UTC");
    expect(await offer()).toEqual({ until: null });
    expect((await post("/api/billing/withdrawal")).status).toBe(409);
  });
  it("gives back the first payment and a yearly renewal in full, and no other", async () => {
    await subscribed({ created: now - 20 * DAY });
    invoices = [charge(now - 6 * DAY), charge(now - 20 * DAY, { amount_paid: 0 })];
    expect(await offer()).toMatchObject({ until: now + 9 * DAY, refund: { amount: 249, currency: "eur" } });
    invoices = [charge(now - 6 * DAY), charge(now - 36 * DAY)];
    expect(await offer()).toEqual({ until: null });
    await subscribed({ created: now - 379 * DAY, product: "pinpoints_yearly" });
    expect(await offer()).toMatchObject({ until: now + 9 * DAY });
    expect(await (await post("/api/billing/withdrawal")).json()).toMatchObject({ refund: { amount: 249, currency: "eur" } });
    // The newest one.
    expect(refunds).toEqual([`pi_${invoices[0]!.id}`]);
    expect(mails[0]!.text).toContain("your last payment of €2.49");
  });
  it("lasts to the end of the fourteenth day", async () => {
    await subscribed({ created: now });
    now += 15 * DAY - 1;
    expect((await offer()).until).toBe(now + 1);
    now += 1;
    expect((await offer()).until).toBeNull();
  });
  it("is for people who live in the EU or UK, wherever they are now", async () => {
    await subscribed();
    country = "US";
    for (const [lives, can] of [["GB", true], ["SE", true], ["US", false], ["CA", false]] as const) {
      buyer.country = lives;
      invoices = lives === "CA" ? [charge(now - DAY, { currency: "usd" })] : [];
      expect((await offer()).until !== null, lives).toBe(can);
    }
    expect((await post("/api/billing/withdrawal")).status).toBe(409);
    expect(stripe.subs[0]!.status).toBe("trialing");
  });
  it("refunds once when it is pressed twice", async () => {
    await subscribed({ created: now - 14 * DAY });
    invoices = [charge(now)];
    const both = await Promise.all([post("/api/billing/withdrawal"), post("/api/billing/withdrawal")]);
    expect(both.filter((r) => r.status === 200)).toHaveLength(1);
    expect(mails).toHaveLength(1);
    expect(refunds).toEqual(["pi_in_1"]);
    expect(stripe.subs[0]!.status).toBe("canceled");
  });
  it("isn't stopped by RevenueCat or the mail service, and sends the email later, even after the account is gone", async () => {
    await subscribed();
    rc.down = true;
    mailDown = true;
    expect(await (await post("/api/billing/withdrawal")).json()).toMatchObject({ emailed: false });
    expect(await hasAccess()).toBe(false);
    rc.down = false;
    expect((await send("/api/account", { method: "DELETE", headers: { origin: ORIGIN } })).status).toBe(200);
    mailDown = false;
    await run();
    expect(mails).toHaveLength(1);
    expect(d1.sqlite.prepare("SELECT email, body FROM notices").all()).toEqual([{ email: null, body: null }].map((x) => expect.objectContaining(x)));
    await run();
    expect(mails).toHaveLength(1);
  });
  it("finishes by itself when Stripe's answer is lost", async () => {
    await subscribed({ created: now - 14 * DAY });
    invoices = [charge(now)];
    answerLost = true;
    expect(await (await post("/api/billing/withdrawal")).json()).toEqual({ at: now, refund: { amount: 249, currency: "eur" }, emailed: false });
    expect(await hasAccess()).toBe(false);
    expect(await offer()).toEqual({ until: null });
    answerLost = false;
    const at = now;
    now += HOUR;
    await run();
    await run();
    expect(refunds).toEqual(["pi_in_1"]);
    expect(mails).toHaveLength(1);
    expect(mails[0]!.text).toContain("your last payment of €2.49");
    expect(d1.sqlite.prepare("SELECT at, email, ended_at, refunded_at FROM withdrawals").get()).toEqual({ at, email: null, ended_at: now, refunded_at: at });
  });
  it("ends the subscription even when the refund never works, and keeps what is owed", async () => {
    await subscribed({ created: now - 14 * DAY });
    invoices = [charge(now)];
    refundsDown = true;
    expect(await (await post("/api/billing/withdrawal")).json()).toMatchObject({ refund: { amount: 249 }, emailed: true });
    expect(stripe.subs[0]!.status).toBe("canceled");
    expect(mails[0]!.text).toContain("Your refund of €2.49 is on its way");
    // It keeps nobody from leaving.
    expect((await send("/api/account", { method: "DELETE", headers: { origin: ORIGIN } })).status).toBe(200);
    for (let i = 0; i < 80; i++) {
      now += HOUR;
      await run();
      if (i === 70) expect(lines).toContainEqual({ event: "refund_abandoned", error: expect.any(String) as string });
    }
    expect(lines.map((l) => l.event)).toEqual(["users.stats"]);
    expect(d1.sqlite.prepare("SELECT invoice, amount, currency, email, refunded_at FROM withdrawals").all()).toEqual([{ invoice: "in_1", amount: 249, currency: "eur", email: null, refunded_at: null }]);
    expect(mails).toHaveLength(1);
    const keys = stripe.calls.filter((c) => c.path === "/refunds").map((c) => c.headers.get("idempotency-key"));
    expect(new Set(keys).size).toBe(72);
    // Somebody fixes it.
    refundsDown = false;
    d1.sqlite.exec("UPDATE withdrawals SET tries = 0");
    await run();
    expect(refunds).toEqual(["pi_in_1"]);
    expect(d1.sqlite.prepare("SELECT * FROM withdrawals").all()).toEqual([]);
  });
  it("ends every subscription of somebody who has two, and gives back what is in time", async () => {
    await subscribed({ created: now - 14 * DAY });
    stripe.subs.push(bought({ id: "sub_2", product: "pinpoints_yearly", created: now - 60 * DAY }), bought({ id: "sub_3", created: now - 10 * DAY }));
    invoices = [charge(now), charge(now - 60 * DAY, { id: "in_2", subscription: "sub_2", amount_paid: 2299 }), charge(now - DAY, { id: "in_3", subscription: "sub_3" })];
    expect(await offer()).toMatchObject({ refund: { amount: 498, currency: "eur" }, subscriptions: 3, unrefunded: 1 });
    expect(await (await post("/api/billing/withdrawal")).json()).toMatchObject({ refund: { amount: 498 }, emailed: true });
    expect(stripe.subs.map((s) => s.status)).toEqual(["canceled", "canceled", "canceled"]);
    expect(refunds.sort()).toEqual(["pi_in_1", "pi_in_3"]);
    expect(mails.map((m) => m.text).filter((t) => t.includes("so it isn't refunded"))).toHaveLength(1);
    expect(mails).toHaveLength(3);
  });
  it("gives back what was charged before a late cancellation, too", async () => {
    await subscribed({ created: now - 14 * DAY + 60 }, { period_type: "trial" });
    cancelsDown = true;
    expect(await (await post("/api/billing/withdrawal")).json()).toMatchObject({ refund: null, emailed: false });
    now += HOUR;
    // The trial ended in between.
    invoices = [charge(now - 60)];
    cancelsDown = false;
    await run();
    expect(mails[0]!.text).toContain("Your refund of €2.49 is on its way");
    await run();
    expect(refunds).toEqual(["pi_in_1"]);
    expect(mails).toHaveLength(1);
  });
  it("doesn't let one that keeps failing hold up the others", async () => {
    const row = d1.sqlite.prepare("INSERT INTO withdrawals (subscription, user_id, at, refunded_at) VALUES (?, ?, ?, 1)");
    stripe.subs = [bought({ id: "sub_bad" }), bought({ id: "sub_good" })];
    row.run("sub_bad", userId, now - 2 * HOUR);
    row.run("sub_good", userId, now - HOUR);
    invoicesDown = "sub_bad";
    await run();
    await run();
    expect(d1.sqlite.prepare("SELECT subscription FROM withdrawals WHERE ended_at IS NOT NULL").all()).toEqual([{ subscription: "sub_good" }]);
    invoicesDown = null;
    await run();
    expect(d1.sqlite.prepare("SELECT COUNT(*) AS n FROM withdrawals WHERE ended_at IS NULL").get()).toEqual({ n: 0 });
  });
  it("tells RevenueCat again until it has heard that everything is done", async () => {
    await subscribed({ created: now - 14 * DAY });
    invoices = [charge(now)];
    const told = () => (d1.sqlite.prepare("SELECT told_at AS at FROM withdrawals").get() as { at: number | null }).at;
    rc.receiptsDown = true;
    expect(await (await post("/api/billing/withdrawal")).json()).toEqual({ at: now, refund: { amount: 249, currency: "eur" }, emailed: true });
    expect([refunds, stripe.subs[0]!.status, told()]).toEqual([["pi_in_1"], "canceled", null]);
    await run();
    expect(lines).toContainEqual({ event: "withdrawal_untold", error: expect.stringContaining("503") as string });
    rc.receiptsDown = false;
    await run();
    await run();
    expect(rc.posted).toEqual([{ user: userId, subscription: "sub_1" }]);
    expect(told()).toBe(now);
    expect(mails).toHaveLength(1);
  });
  it("tells RevenueCat of the end at once, and again after a refund that came later", async () => {
    await subscribed({ created: now - 14 * DAY });
    invoices = [charge(now)];
    refundsDown = true;
    await post("/api/billing/withdrawal");
    expect(rc.posted).toHaveLength(1);
    await run();
    expect(rc.posted).toHaveLength(1);
    refundsDown = false;
    await run();
    await run();
    expect(rc.posted).toEqual([1, 2].map(() => ({ user: userId, subscription: "sub_1" })));
  });
  it("tells RevenueCat nothing about an account that is gone", async () => {
    await subscribed({ created: now - 14 * DAY });
    invoices = [charge(now)];
    refundsDown = true;
    await post("/api/billing/withdrawal");
    expect((await send("/api/account", { method: "DELETE", headers: { origin: ORIGIN } })).status).toBe(200);
    refundsDown = false;
    let asked = 0;
    rc.onRead = () => void asked++;
    await run();
    expect(refunds).toEqual(["pi_in_1"]);
    expect([rc.posted.length, asked]).toEqual([1, 0]);
  });
  it("never takes a payment it can't read for one already given back", async () => {
    await subscribed({ created: now - 14 * DAY });
    invoices = [charge(now)];
    givenBack = undefined as unknown as number;
    expect((await send("/api/billing/withdrawal")).status).toBe(503);
    expect((await post("/api/billing/withdrawal")).status).toBe(503);
    expect(await hasAccess()).toBe(true);
  });
  it("counts even while Stripe can't end it, and buying again or leaving waits for that", async () => {
    await subscribed({ created: now - 14 * DAY });
    invoices = [charge(now)];
    const real = stripe.subs[0]!;
    cancelsDown = true;
    expect((await post("/api/billing/withdrawal")).status).toBe(200);
    expect(real.status).toBe("trialing");
    expect((await post("/api/billing/checkout", { plan: "monthly", trial: false })).status).toBe(503);
    expect((await send("/api/account", { method: "DELETE", headers: { origin: ORIGIN } })).status).toBe(503);
    cancelsDown = false;
    expect((await post("/api/billing/checkout", { plan: "monthly", trial: false })).status).toBe(200);
    expect(refunds).toEqual(["pi_in_1"]);
    expect(real.status).toBe("canceled");
    expect(mails).toHaveLength(1);
  });
  it("keeps access closed when RevenueCat is behind, until they buy again", async () => {
    await subscribed({}, { unsubscribe_detected_at: iso(now - 60) });
    await post("/api/billing/withdrawal");
    now += 60;
    expect(await look()).toBe(false);
    await run();
    // Nothing about using it until the end of the month.
    expect(mails.map((m) => m.subject)).toEqual(["You withdrew from your Pinpoints subscription"]);
    expect(d1.sqlite.prepare("SELECT COUNT(*) AS n FROM notices WHERE sent_at IS NULL").get()).toEqual({ n: 0 });
    setPurchase("pinpoints_monthly", paid({ purchase_date: iso(now), expires_date: iso(now + 30 * DAY) }));
    stripe.subs.push(bought({ id: "sub_2", status: "active", created: now, start: now, end: now + 30 * DAY }));
    expect(await look()).toBe(true);
  });
  it("gives back only what somebody else hasn't already", async () => {
    await subscribed({ created: now - 14 * DAY });
    invoices = [charge(now)];
    givenBack = 100;
    expect(await offer()).toMatchObject({ refund: { amount: 149 } });
    givenBack = 249;
    expect(await offer()).toMatchObject({ refund: null });
    expect(await (await post("/api/billing/withdrawal")).json()).toMatchObject({ refund: null });
    expect(refunds).toEqual([]);
  });
  it("needs a session and our own page", async () => {
    expect((await send("/api/billing/withdrawal", {}, "")).status).toBe(401);
    expect((await post("/api/billing/withdrawal", {}, "")).status).toBe(401);
    expect((await send("/api/billing/withdrawal", { method: "POST", headers: { origin: "https://x.example" } })).status).toBe(403);
  });
});

const lines: Record<string, unknown>[] = [];
const run = async () => {
  lines.length = 0;
  await hourly(env, { fetch: fakeFetch, now: () => now, clock: () => now * 1000 + ticks++, wait, log: (l) => void lines.push(JSON.parse(l) as Record<string, unknown>) });
};

describe("the hourly run", () => {
  const customer = () => d1.sqlite.prepare("UPDATE users SET stripe_customer = 'cus_1' WHERE id = ?").run(userId);
  it("does nothing while payment is off", async () => {
    env.BILLING_MODE = "off";
    await run();
    expect(lines).toEqual([]);
  });
  it("asks about people nobody has asked about for a day, and lets a few bad ones block nobody", async () => {
    paidMonth();
    await look();
    let asked = 0;
    rc.onRead = () => void asked++;
    await run();
    expect(asked).toBe(0);
    now += DAY + 1;
    setPurchase("pinpoints_monthly", paid({ refunded_at: iso(now - 5) }));
    refunds = ["pi_in_1"];
    await run();
    expect(asked).toBe(1);
    expect(await hasAccess()).toBe(false);

    d1.sqlite.exec("DELETE FROM subscriptions");
    stripe.subs = [];
    setPurchase("pinpoints_monthly", paid());
    await look();
    now += DAY + 1;
    rc.down = true;
    await run();
    expect(lines).toContainEqual({ event: "subscription_check_failed", accounts: 1, error: "RevenueCat answered 503" });
    asked = 0;
    rc.down = false;
    await run();
    expect(asked).toBe(0);
    now += HOUR + 1;
    await run();
    expect(asked).toBe(1);
  });
  it("tells them of the 14 days when a first payment succeeds late", async () => {
    customer();
    const end = now;
    const at = (over: object) => { stripe.subs = [bought({ created: end - 14 * DAY, start: end, end: end + 30 * DAY, trialEnd: end, ...over })]; };
    setPurchase("pinpoints_monthly", paid({ expires_date: iso(end + 60 * DAY) }));
    at({ status: "trialing", start: end - 14 * DAY, end });
    now = end - HOUR;
    await look();
    // Stripe calls it active for an hour before it tries the card.
    now = end + 60;
    at({ status: "active" });
    await look();
    await run();
    expect(mails).toEqual([]);
    now = end + HOUR;
    at({ status: "past_due" });
    await look();
    now = end + 2 * DAY + HOUR;
    await run();
    expect(await hasAccess()).toBe(false);
    now = end + 10 * DAY;
    at({ status: "active" });
    invoices = [{ id: "in_1", subscription: "sub_1", amount_paid: 249, currency: "eur", created: now }];
    expect(await look()).toBe(true);
    await run();
    await run();
    expect(mails).toHaveLength(1);
    expect(mails[0]!.text).toContain("14 days");
  });
  it("tells people in the EU and UK that they cancelled, once, and nobody else", async () => {
    customer();
    stripe.subs = [bought({ ends: true })];
    setPurchase("pinpoints_monthly", paid({ unsubscribe_detected_at: iso(now - 60) }));
    await look();
    await look();
    await run();
    await run();
    expect(mails.map((m) => m.subject)).toEqual(["Your Pinpoints subscription is cancelled"]);
    expect(mails[0]!.text).toContain("until 13 February 2027");
    buyer.country = "US";
    setPurchase("pinpoints_monthly", paid({ unsubscribe_detected_at: iso(now - 30) }));
    await look();
    await run();
    expect(mails).toHaveLength(1);
    expect(lines.map((l) => l.event)).toEqual(["users.stats"]);
  });
  it("tells someone who pays in euros from elsewhere that they cancelled", async () => {
    customer();
    buyer.country = "US";
    stripe.subs = [bought({ ends: true })];
    invoices = [{ id: "in_1", subscription: "sub_1", amount_paid: 249, currency: "eur", created: now - 20 * DAY }];
    setPurchase("pinpoints_monthly", paid({ purchase_date: iso(now - 10 * DAY), unsubscribe_detected_at: iso(now - 60) }));
    await look();
    await run();
    expect(mails.map((m) => m.subject)).toEqual(["Your Pinpoints subscription is cancelled"]);
  });
  it("doesn't tell someone they cancelled who changed their mind, or whose card failed", async () => {
    customer();
    stripe.subs = [bought({ ends: true })];
    setPurchase("pinpoints_monthly", paid({ unsubscribe_detected_at: iso(now - 60) }));
    await look();
    stripe.subs[0]!.ends = false;
    await run();
    setPurchase("pinpoints_monthly", paid({ unsubscribe_detected_at: iso(now - 30), billing_issues_detected_at: iso(now - 30) }));
    await look();
    stripe.subs[0]!.ends = true;
    await run();
    expect(mails).toEqual([]);
    expect(d1.sqlite.prepare("SELECT COUNT(*) AS n FROM notices WHERE sent_at IS NULL AND kind = 'cancelled'").get()).toEqual({ n: 0 });
  });
  it("waits for Stripe to list a payment that RevenueCat knows of", async () => {
    customer();
    stripe.subs = [bought({ status: "active", created: now - 14 * DAY })];
    setPurchase("pinpoints_monthly", paid({ original_purchase_date: iso(now - 14 * DAY), purchase_date: iso(now) }));
    await look();
    await run();
    expect(mails).toEqual([]);
    invoices = [{ id: "in_1", subscription: "sub_1", amount_paid: 249, currency: "eur", created: now }];
    now += HOUR;
    await run();
    expect(mails).toHaveLength(1);
  });
  it("gives up on an email that never works, and forgets the address", async () => {
    customer();
    stripe.subs = [bought()];
    setPurchase("pinpoints_monthly", paid());
    await look();
    mailDown = true;
    await post("/api/billing/withdrawal");
    d1.sqlite.exec("UPDATE notices SET tries = 71");
    await run();
    expect(lines).toContainEqual({ event: "email_abandoned", kind: "withdrawn", error: expect.any(String) as string });
    expect(d1.sqlite.prepare("SELECT email, body, sent_at IS NULL AS waits FROM notices").get()).toEqual({ email: null, body: null, waits: 0 });
  });
  it("stays within the requests that Cloudflare allows a run", async () => {
    for (let i = 0; i < 40; i++) {
      const { id } = await person(`many${i}`);
      d1.sqlite.prepare("UPDATE users SET stripe_customer = ? WHERE id = ?").run(`cus_${i}`, id);
      stripe.subs.push(bought({ id: `sub_${i}`, customer: `cus_${i}`, created: now - 14 * DAY }));
      invoices.push({ id: `in_${i}`, subscription: `sub_${i}`, amount_paid: 249, currency: "eur", created: now });
      setPurchase("pinpoints_monthly", paid({ original_purchase_date: iso(now - 14 * DAY), purchase_date: iso(now) }), id);
      d1.sqlite.prepare("INSERT INTO withdrawals (subscription, user_id, at, invoice, amount, currency, email) VALUES (?, ?, ?, ?, 249, 'eur', 'x@example.com')").run(`sub_${i}`, id, now, `in_${i}`);
      d1.sqlite.prepare("INSERT INTO notices (key, user_id, kind, about_at, created_at) VALUES (?, ?, 'charged', ?, ?)").run(`n${i}`, id, now, now);
      // Refunded, so that each check also has something to cancel.
      if (i % 2) setPurchase("pinpoints_monthly", paid({ refunded_at: iso(now) }), id);
      if (i % 2) refunds.push(`pi_in_${i}`);
      d1.sqlite.prepare("INSERT INTO web_subscriptions (subscription, user_id, refunded_at, untold_at) VALUES (?, ?, ?, 1)").run(`sub_${i}`, id, i % 4 ? null : now);
    }
    d1.sqlite.exec("INSERT INTO subscriptions (user_id, store, sandbox, product_id, is_trial, period_started_at, expires_at, will_renew, checked_at, read_at) SELECT id, 'stripe', 1, 'pinpoints_monthly', 0, 1799000000, 1900000000, 1, 0, 0 FROM users WHERE stripe_customer IS NOT NULL");
    let requests = 0;
    const counting = ((...a: Parameters<typeof fetch>) => { requests++; return fakeFetch(...a); }) as typeof fetch;
    lines.length = 0;
    await hourly(env, { fetch: counting, now: () => now, clock: () => now * 1000 + ticks++, wait, log: (l) => void lines.push(JSON.parse(l) as Record<string, unknown>) });
    expect(requests).toBeGreaterThan(20);
    // Each line may be sent to the log service.
    expect(requests + lines.length).toBeLessThanOrEqual(50);
    expect(mails.length).toBeGreaterThan(0);
    expect(lines.at(-1)).toMatchObject({ event: "users.stats" });
  });
  it("tells them of the 14 days after a first payment, and not after a monthly renewal", async () => {
    customer();
    stripe.subs = [bought({ status: "active", created: now - 14 * DAY })];
    invoices = [{ id: "in_1", subscription: "sub_1", amount_paid: 249, currency: "eur", created: now }];
    const start = { original_purchase_date: iso(now - 14 * DAY), purchase_date: iso(now) };
    setPurchase("pinpoints_monthly", paid(start));
    await look();
    await run();
    expect(mails.map((m) => m.subject)).toEqual(["You can still withdraw from your Pinpoints subscription"]);
    expect(mails[0]!.text).toContain("until 29 January 2027");
    now += 30 * DAY;
    token = await new AccountStore(d1.db).startSession(userId, now);
    invoices.push({ ...invoices[0]!, id: "in_2", created: now });
    setPurchase("pinpoints_monthly", paid({ ...start, purchase_date: iso(now) }));
    await look();
    await run();
    expect(mails).toHaveLength(1);
  });
  describe("before a yearly payment", () => {
    const yearly = async (next: number, o: { trial?: boolean; country?: string } = {}) => {
      customer();
      buyer.country = o.country ?? "GB";
      const started = o.trial ? next - 14 * DAY : next - 365 * DAY;
      stripe.subs = [bought({ product: "pinpoints_yearly", status: o.trial ? "trialing" : "active", created: started, next })];
      if (!o.trial) invoices = [{ id: "in_1", subscription: "sub_1", amount_paid: 1799, currency: "gbp", created: started }];
      setPurchase("pinpoints_yearly", paid({ period_type: o.trial ? "trial" : "normal", purchase_date: iso(started), expires_date: iso(next) }));
      await look();
    };
    it("reminds them once, 35 days ahead, with all that the law wants said", async () => {
      const next = now + 35 * DAY + 60;
      await yearly(next);
      await run();
      expect(mails).toEqual([]);
      now += HOUR;
      await run();
      await run();
      expect(mails).toHaveLength(1);
      expect(mails[0]!.subject).toBe("Reminder: your Pinpoints subscription renews on 19 February 2027");
      for (const part of ["charged £19.99, VAT included", "last payment was £17.99, so this one is £2.00 more", "next payment would be on 19 February 2028", "cancel before 19 February 2027 at 08:01 UTC", "pinpoints.ethanasm.me/account"]) expect(mails[0]!.text).toContain(part);
      now += 20 * DAY;
      await run();
      expect(mails).toHaveLength(1);
    });
    it("reminds them in a trial too, ten days ahead", async () => {
      await yearly(now + 11 * DAY, { trial: true });
      await run();
      expect(mails).toEqual([]);
      now += DAY;
      await run();
      expect(mails.map((m) => m.subject)).toEqual(["Reminder: your Pinpoints subscription starts charging on 26 January 2027"]);
      expect(mails[0]!.text).not.toContain("last payment");
    });
    it("leaves out other countries, the monthly plan and those who cancelled", async () => {
      await yearly(now + 20 * DAY, { country: "US" });
      invoices = [];
      await run();
      d1.sqlite.exec("DELETE FROM notices");
      buyer.country = "GB";
      d1.sqlite.exec("UPDATE subscriptions SET product_id = 'pinpoints_monthly'");
      await run();
      d1.sqlite.exec("UPDATE subscriptions SET product_id = 'pinpoints_yearly', will_renew = 0");
      await run();
      expect(mails).toEqual([]);
      expect(d1.sqlite.prepare("SELECT * FROM notices").all()).toEqual([]);
    });
    it("waits when only Stripe knows they cancelled, and reminds them if they change their mind", async () => {
      await yearly(now + 20 * DAY);
      stripe.subs[0]!.ends = true;
      await run();
      expect(mails).toEqual([]);
      stripe.subs[0]!.ends = false;
      await run();
      expect(mails).toHaveLength(1);
    });
    it("doesn't compare a price without tax to a payment with it", async () => {
      await yearly(now + 20 * DAY);
      buyer.country = "US";
      invoices = [{ ...invoices[0]!, amount_paid: 2379, currency: "usd" }];
      await run();
      expect(mails).toEqual([]);
      // Someone in Germany who subscribed from the US.
      const renewal = { at: now, amount: 1999, currency: "usd", trial: false, last: 2379 };
      expect(renewsMail(renewal).text).toContain("charged $19.99 plus tax where it applies, unless you cancel first. Your last payment was $23.79, with any tax.");
      expect(renewsMail({ ...renewal, currency: "eur", last: 2299 }).text).toContain("so this one is €3.00 less");
    });
    it("knows the last day of February", () => {
      const at = Date.UTC(2028, 1, 29, 12) / 1000;
      expect(renewsMail({ at, amount: 1999, currency: "gbp", trial: false, last: 1999 }).text).toContain("next payment would be on 28 February 2029");
    });
    it("finds the yearly plan of somebody who has a newer monthly one too", async () => {
      await yearly(now + 20 * DAY);
      stripe.subs.push(bought({ id: "sub_2", next: now + 5 * DAY }));
      await run();
      expect(mails.map((m) => m.subject)).toEqual(["Reminder: your Pinpoints subscription renews on 4 February 2027"]);
    });
    it("keeps trying until the payment", async () => {
      await yearly(now + 20 * DAY);
      mailDown = true;
      await run();
      d1.sqlite.exec("UPDATE notices SET tries = 200");
      await run();
      mailDown = false;
      await run();
      expect(mails).toHaveLength(1);
    });
    it("says nothing once the payment is over", async () => {
      await yearly(now + 20 * DAY);
      mailDown = true;
      await run();
      mailDown = false;
      stripe.subs[0]!.next = now + 385 * DAY;
      await run();
      expect(mails).toEqual([]);
      expect(d1.sqlite.prepare("SELECT COUNT(*) AS n FROM notices WHERE sent_at IS NULL").get()).toEqual({ n: 0 });
    });
  });
  it("keeps what it can't send, and says so without an address", async () => {
    customer();
    stripe.subs = [bought({ ends: true })];
    env.RESEND_API_KEY = undefined;
    setPurchase("pinpoints_monthly", paid({ purchase_date: iso(now - 10 * DAY), unsubscribe_detected_at: iso(now - 60) }));
    await look();
    await run();
    expect(lines).toContainEqual({ event: "email_misconfigured", waiting: 1 });
    env.RESEND_API_KEY = "re_1";
    mailDown = true;
    await run();
    expect(lines).toContainEqual({ event: "emails_waiting", waiting: 1 });
    mailDown = false;
    await run();
    expect(mails).toHaveLength(1);
    expect(JSON.stringify(lines)).not.toContain("example.com");
  });
  it("puts the billing page's settings back, and only when they are wrong", async () => {
    const asked = () => stripe.calls.filter((c) => c.path.startsWith("/billing_portal/configurations/"));
    await run();
    expect(asked().map((c) => c.method)).toEqual(["GET"]);
    expect(asked()[0]!.path).toBe(`/billing_portal/configurations/${env.STRIPE_PORTAL_CONFIGURATION}`);
    for (const wrong of [{ browser_binding: { enabled: true } }, { invoice_history: { enabled: true } }]) {
      stripe.portal = { ...stripe.portal, ...wrong };
      await run();
      expect(stripe.portal).toEqual({ browser_binding: { enabled: false }, invoice_history: { enabled: false } });
      expect(lines).toContainEqual({ event: "portal_settings_put_back" });
    }
    expect([...asked().at(-1)!.form.keys()]).toEqual(["features[browser_binding][enabled]", "features[invoice_history][enabled]"]);
  });
  it("does the rest of the hour's work when the billing page can't be read", async () => {
    stripe.down = true;
    await run();
    expect(lines.map((l) => l.event)).toEqual(["portal_settings_failed", "users.stats"]);
    // Or when the key may not change it.
    stripe.down = false;
    stripe.portalFixed = true;
    stripe.portal.browser_binding.enabled = true;
    await run();
    expect(lines.map((l) => l.event)).toEqual(["portal_settings_failed", "users.stats"]);
  });
  it("counts people without naming them", async () => {
    const other = await person("g2");
    for (const [id, ago] of [[userId, 0], [other.id, 0], [other.id, 40], [userId, 8]] as const) await noteActivity(d1.db, id, now - ago * DAY, () => {});
    d1.sqlite.prepare("UPDATE users SET created_at = ? WHERE id = ?").run(now - 3 * DAY, other.id);
    env.BILLING_MODE = "live";
    env.STRIPE_SECRET_KEY = "rk_live_1";
    setPurchase("pinpoints_monthly", paid({ is_sandbox: false, period_type: "trial" }));
    await look();
    await run();
    expect(lines).toEqual([{ event: "users.stats", total: 2, new_1d: 1, new_7d: 2, active_1d: 2, active_7d: 2, active_30d: 2, trialing: 1, paying: 0 }]);
    expect(d1.sqlite.prepare("SELECT COUNT(*) AS n FROM user_activity_days").get()).toEqual({ n: 3 });
  });
});

describe("the page", () => {
  const files: Record<string, string> = { "/": '<html lang="en">map</html>', "/account": '<html lang="en">account</html>' };
  const open = async (path = "/", o: { cookies?: string; method?: string } = {}) => {
    const cookies = o.cookies ?? `__Host-pp-session=${token}`;
    const request = new Request(ORIGIN + path, { method: o.method ?? "GET", headers: { "cf-ipcountry": country, ...(cookies ? { cookie: cookies } : {}) } });
    return handlePage(request, env, { fetch: fakeFetch, now: () => now, clock: () => now * 1000 + ticks++, log: (l) => console.error(l), file: async (path) => new Response(files[path]) });
  };
  it("is the plain site while payment is off", async () => {
    env.BILLING_MODE = undefined;
    expect(await open()).toBeNull();
  });
  it("is the map for someone with access and the account page for everyone else", async () => {
    expect(await (await open("/", { cookies: "" }))!.text()).toContain("account");
    expect(await (await open("/?in=maui-us-hi"))!.text()).toContain("account");
    expect(await account()).toMatchObject({ access: false, until: null });
    setPurchase("pinpoints_monthly", paid());
    await look();
    const told = (await account()) as unknown as { until: number; subscriptions: { expiresAt: number }[] };
    // Never before what was paid for is over.
    expect(told.until).toBeGreaterThan(now);
    expect(told.until).toBeGreaterThanOrEqual(told.subscriptions[0]!.expiresAt);
    const res = (await open("/?in=maui-us-hi"))!;
    expect(await res.text()).toBe('<html lang="en">map</html>');
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await (await open("/index.html"))!.text()).toContain("map");
    expect(d1.sqlite.prepare("SELECT COUNT(*) AS n FROM user_activity_days").get()).toEqual({ n: 1 });
  });
  it("opens it for the people who never pay, who have no subscription and can't buy one", async () => {
    d1.sqlite.exec("UPDATE identities SET email = 'pal@gmail.com', trusted_email = 'pal@gmail.com'");
    expect(await (await open())!.text()).not.toContain("map</html>");
    env.FREE_PEOPLE = "someone@example.com, Pal@Gmail.com";
    expect(await (await open())!.text()).toContain("map</html>");
    expect(await account()).toMatchObject({ access: true, free: true, subscriptions: [], until: Number.MAX_SAFE_INTEGER });
    expect((await post("/api/billing/checkout", { plan: "monthly" })).status).toBe(409);
    expect(stripe.calls.filter((c) => c.path === "/checkout/sessions" && c.method === "POST")).toEqual([]);
    expect(d1.sqlite.prepare("SELECT COUNT(*) AS n FROM subscriptions").get()).toEqual({ n: 0 });
    // An address that nobody vouched for counts for nothing.
    d1.sqlite.exec("UPDATE identities SET trusted_email = NULL");
    expect(await (await open())!.text()).not.toContain("map</html>");
  });
  it("has Pro for as long as someone has paid, once the map is free", async () => {
    env.FREE_MAP = "on";
    const marked = async () => (await (await open())!.text()).includes("data-free");
    expect(await marked()).toBe(true);
    const purchase = paid();
    setPurchase("pinpoints_monthly", purchase);
    await look();
    expect(await marked()).toBe(false);
    setPurchase("pinpoints_monthly", { ...purchase, unsubscribe_detected_at: iso(now) });
    await look();
    now = Math.floor(Date.parse(String(purchase.expires_date)) / 1000) - 1;
    expect(await marked()).toBe(false);
    now += 1;
    expect(await marked()).toBe(true);
  });
  it("marks those people in the count of sign-ins", async () => {
    const hooks = () => accountHooks(env, { fetch: fakeFetch, now: () => now });
    expect(await hooks().isTester(userId)).toBe(false);
    d1.sqlite.exec("UPDATE users SET free = 1");
    expect(await hooks().isTester(userId)).toBe(true);
  });
  it("marks someone who was invited too, and still has them pay", async () => {
    // The address they were let in with, even if Google doesn't vouch that it is still theirs.
    d1.sqlite.exec("UPDATE identities SET email = 'pal@example.com', trusted_email = NULL");
    env.TEST_PEOPLE = "someone@example.com, Pal@Example.com";
    expect(await accountHooks(env, { fetch: fakeFetch, now: () => now }).isTester(userId)).toBe(true);
    expect(await account()).toMatchObject({ access: false, free: false });
    expect(await (await open())!.text()).not.toContain("map</html>");
  });
  it("opens the map when the visit can't be counted", async () => {
    d1.sqlite.exec("UPDATE users SET free = 1; DROP TABLE user_activity_days");
    expect(await (await open())!.text()).toContain("map</html>");
    expect((await send("/api/account")).status).toBe(200);
  });
  it("leaves every other address to the files", async () => {
    for (const path of ["/support", "/account", "/data/app.json", "/assets/x.js", "/privacy"]) expect(await open(path)).toBeNull();
    expect(await open("/", { method: "POST" })).toBeNull();
  });
  it("asks before Google's panel where the law says so, or when the country isn't known", async () => {
    d1.sqlite.exec("UPDATE users SET free = 1");
    for (const [from, asks] of [["US", false], ["DE", true], ["GB", true], ["CH", true], ["GP", true], ["XX", true], ["T1", true], ["", true]] as const) {
      country = from;
      expect((await (await open())!.text()).includes("data-ask-google"), from).toBe(asks);
    }
  });
  it("says sorry and shows nothing when it can't check, and never opens the map by mistake", async () => {
    env.ACCOUNTS = undefined;
    const res = (await open())!;
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain("map</html>");
  });
  it("extends the session's cookie along with the session", async () => {
    expect((await open())!.headers.getSetCookie()).toEqual([]);
    now += 2 * DAY;
    expect((await open())!.headers.getSetCookie()[0]).toMatch(/^__Host-pp-session=/);
  });
});
