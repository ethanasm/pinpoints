// Pro that comes with a Vacation Price Tracker plan, with that app's server played by the test.
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeServer } from "../../mobile/src/pay/server.ts";
import { handleAccounts } from "../src/accounts/routes.ts";
import { AccountStore } from "../src/accounts/store.ts";
import { Billing } from "../src/billing/access.ts";
import type { BillingEnv } from "../src/billing/config.ts";
import { handleIncluded } from "../src/billing/included.ts";
import { BillingStore } from "../src/billing/store.ts";
import { accountHooks, handleBilling } from "../src/billing/routes.ts";
import { handlePage } from "../src/gate.ts";
import { hourly } from "../src/hourly.ts";
import worker from "../src/index.ts";
import { testD1 } from "./d1.ts";

const SITE = "https://pinpoints.example";
const NOW = 1_800_000_000;
const MINUTE = 60;
const HOUR = 3_600;
const DAY = 24 * HOUR;
const TOKEN = "t".repeat(32);
const KEY = "k".repeat(32);
const EMAIL = "anna@gmail.com";
const hashOf = (email: string) => createHmac("sha256", KEY).update(email).digest("hex");
interface Case { case: string; answer: object; open: [number, boolean][] }
const cases = (JSON.parse(readFileSync(new URL("../../web/e2e/atlas/contract.json", import.meta.url), "utf8")) as { access: Case[] }).access;

let d1: ReturnType<typeof testD1>;
let env: BillingEnv;
let now: number;
let userId: string;
let token: string;
let log: string[];
/** What was asked, and how their server answers. */
let asked: { url: string; init: RequestInit; hash: string }[];
let vpt: (hash: string) => Response | Promise<Response>;

const plan = (until: number, over: object = {}) => Response.json({ active: true, access_until: until, in_renewal_buffer: false, checked_at: now, ...over });
const none = (over: object = {}) => Response.json({ active: false, access_until: null, in_renewal_buffer: false, checked_at: now, ...over });
const fakeFetch = (async (url: string, init: RequestInit) => {
  expect(new URL(url).hostname).toBe("vacation-price-tracker.ethanasm.me");
  const hash = (JSON.parse(String(init.body)) as { email_hash: string }).email_hash;
  asked.push({ url, init, hash });
  return vpt(hash);
}) as unknown as typeof fetch;
const deps = () => ({ fetch: fakeFetch, now: () => now, clock: () => now * 1000, log: (line: string) => { log.push(line); } });

const send = async (path: string, init: RequestInit = {}) => {
  const headers = new Headers(init.headers);
  if (!headers.has("authorization")) headers.set("cookie", `__Host-pp-session=${token}`);
  headers.set("cf-ipcountry", "US");
  const request = new Request(SITE + path, { ...init, headers });
  const d = deps();
  return await handleAccounts(request, env, { ...d, ...accountHooks(env, d) }) ?? await handleBilling(request, env, d) ?? await handleIncluded(request, env, d)
    ?? await handlePage(request, env, { ...d, file: async (file) => new Response(`<html lang="en">${file === "/" ? "the map" : "the front page"}</html>`) }) ?? new Response(null, { status: 404 });
};
const account = async () => (await (await send("/api/account")).json()) as { access: boolean; until: number | null; bundledUntil?: number };
const revoke = (body: unknown, auth = TOKEN) => send("/internal/v1/vpt-entitlement-revoked", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { authorization: `Bearer ${auth}` } });
const person = async (subject: string, email: string | null, provider: "google" | "apple" = "google") => {
  const store = new AccountStore(d1.db);
  const made = await store.signIn({ provider, subject, email, trustedEmail: email, appleToken: null }, null, now);
  return { id: made.userId, token: await store.startSession(made.userId, now) };
};
/** A subscription of their own, as it stands in the database. */
const own = (expires: number) => vi.spyOn(BillingStore.prototype, "subscriptions").mockResolvedValue([{
  store: "app_store", productId: "pinpoints_yearly", isTrial: false, expiresAt: expires, willRenew: false, problemSince: null, checkedAt: now, periodStartedAt: now - DAY, sandbox: false,
} as never]);

beforeEach(async () => {
  vi.restoreAllMocks();
  d1 = testD1();
  now = NOW;
  log = [];
  asked = [];
  vpt = () => plan(now + 10 * DAY);
  env = { BILLING_MODE: "test", TEST_PEOPLE: "*", ACCOUNTS: d1.db, ACCOUNTS_SECRET: "s".repeat(32), GOOGLE_CLIENT_ID: "g", GOOGLE_CLIENT_SECRET: "g", INCLUDED_PRO: "on", PINPOINTS_TOKEN: TOKEN, PINPOINTS_EMAIL_SECRET: KEY };
  ({ id: userId, token } = await person("g1", EMAIL));
});

describe("switched off", () => {
  it("is off on the live site", () => {
    expect(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8")).toMatch(/"INCLUDED_PRO": "off"/);
  });
  it("asks nobody and changes no answer without the switch or either secret", async () => {
    for (const over of [{ INCLUDED_PRO: undefined }, { INCLUDED_PRO: "off" }, { INCLUDED_PRO: "true" }, { PINPOINTS_TOKEN: undefined }, { PINPOINTS_EMAIL_SECRET: "" }, { PINPOINTS_TOKEN: "short" }]) {
      env = { ...env, INCLUDED_PRO: "on", PINPOINTS_TOKEN: TOKEN, PINPOINTS_EMAIL_SECRET: KEY, ...over };
      const answer = await account();
      expect(answer.access).toBe(false);
      expect(answer).not.toHaveProperty("bundledUntil");
      expect(await (await send("/")).text()).toContain("front page");
      await hourly(env, deps());
    }
    expect(asked).toEqual([]);
  });
  it("doesn't have the route for early ends until the secrets are there", async () => {
    env.PINPOINTS_TOKEN = undefined;
    expect((await revoke({ email_hash: hashOf(EMAIL), revoked_at: now })).status).toBe(404);
  });
  it("keeps what was given to its own end when it is switched off later, and still hears of an early end", async () => {
    expect(await account()).toMatchObject({ access: true, until: null, bundledUntil: NOW + 10 * DAY });
    env.INCLUDED_PRO = "off";
    now += 5 * DAY;
    expect((await account()).access).toBe(true);
    await revoke({ email_hash: hashOf(EMAIL), revoked_at: now });
    expect((await account()).access).toBe(false);
    expect(asked).toHaveLength(1);
  });
  it("says nothing of it at a sign-in, even when another setting is wrong", async () => {
    Object.assign(env, { PINPOINTS_TOKEN: undefined, STRIPE_SECRET_KEY: "rk_live_1" });
    await accountHooks(env, deps()).afterSignIn(userId);
    expect(log).toEqual([]);
  });
  it("says every hour when it is on without its secrets, and breaks nothing", async () => {
    env.PINPOINTS_TOKEN = "short";
    await hourly(env, deps());
    expect(log.join()).toContain("included_misconfigured");
    expect((await send("/api/account")).status).toBe(200);
  });
});

describe("what Vacation Price Tracker says", () => {
  it("is asked with a keyed hash and no address, and nobody's redirect is followed", async () => {
    d1.sqlite.exec("UPDATE identities SET trusted_email = ' Anna@Gmail.com '");
    await account();
    const { url, init, hash } = asked[0]!;
    expect(url).toBe("https://vacation-price-tracker.ethanasm.me/v1/internal/entitlement");
    expect(hash).toBe(hashOf(EMAIL));
    expect(init).toMatchObject({ method: "POST", redirect: "manual", headers: { authorization: `Bearer ${TOKEN}` } });
    expect(JSON.stringify(init).toLowerCase()).not.toContain("anna");
    expect(JSON.stringify(d1.sqlite.prepare("SELECT * FROM included_access").all()).toLowerCase()).not.toContain("anna");
  });

  it.each(cases)("opens as both apps agreed: $case", async ({ answer, open }) => {
    vpt = () => Response.json(answer);
    await account();
    env.INCLUDED_PRO = "off";
    for (const [at, is] of open) {
      now = at;
      expect((await account()).access, String(at)).toBe(is);
      expect((await (await send("/")).text()).includes("the map"), String(at)).toBe(is);
    }
  });

  it("opens nothing with an answer that makes no sense, and says so without saying who", async () => {
    const until = now + DAY;
    for (const body of ["no", null, {}, { active: true }, { active: "true", access_until: until, in_renewal_buffer: false, checked_at: now }, { active: true, access_until: null, in_renewal_buffer: false, checked_at: now },
      { active: true, access_until: String(until), in_renewal_buffer: false, checked_at: now }, { active: true, access_until: until * 1000, in_renewal_buffer: false, checked_at: now }, { active: true, access_until: until + 0.5, in_renewal_buffer: false, checked_at: now },
      { active: false, access_until: until, in_renewal_buffer: false, checked_at: now }, { active: true, access_until: until, in_renewal_buffer: false, checked_at: now + HOUR }, { active: true, access_until: until, in_renewal_buffer: false, checked_at: now - HOUR }, { active: true, access_until: until, checked_at: now }]) {
      d1.sqlite.exec("DELETE FROM included_access");
      log = [];
      vpt = () => Response.json(body);
      expect((await account()).access, JSON.stringify(body)).toBe(false);
      expect(log.join()).toContain("included_check_failed");
      expect(log.join()).not.toMatch(new RegExp(`${hashOf(EMAIL)}|anna|${userId}`, "i"));
    }
  });

  it("keeps access through an outage to its end, never past it, and asks at most once a minute", async () => {
    vpt = () => plan(NOW + 2 * DAY);
    await account();
    for (const down of [() => { throw new TypeError("down"); }, () => new Response("", { status: 503 }), () => new Response("", { status: 401 }), () => new Response(null, { status: 302, headers: { location: "https://example.com" } }), () => new Response("not json")]) {
      vpt = down;
      now += DAY / 4;
      d1.sqlite.exec("UPDATE included_access SET next_check_at = 0");
      const before = asked.length;
      expect(await account()).toMatchObject({ access: true, bundledUntil: NOW + 2 * DAY });
      await account();
      expect(asked).toHaveLength(before + 1);
    }
    now = NOW + 2 * DAY;
    expect((await account()).access).toBe(false);
  });

  it.each([["no answer", () => { throw new TypeError("down"); }], ["switched off", () => new Response("", { status: 404 })]] as [string, () => Response][])("asks at the end whatever went wrong just before it: %s", async (_, down) => {
    const end = NOW + 120;
    vpt = () => plan(end);
    await account();
    now = end - 30;
    await accountHooks(env, deps()).afterSignIn(userId);
    vpt = down;
    expect((await account()).access).toBe(true);
    // Still away at the end: closed to the second, and back within a minute of its return.
    now = end;
    expect((await account()).access).toBe(false);
    expect(asked).toHaveLength(3);
    now += 59;
    vpt = () => plan(end + DAY, { in_renewal_buffer: true });
    expect((await account()).access).toBe(false);
    now += 1;
    expect(await account()).toMatchObject({ access: true, bundledUntil: end + DAY });
    // Back before the end, and renewed: nobody notices.
    vpt = down;
    now = end + DAY - 10;
    await accountHooks(env, deps()).afterSignIn(userId);
    await account();
    now = end + DAY;
    vpt = () => plan(end + 30 * DAY);
    expect((await account()).access).toBe(true);
  });

  it("asks again a minute later when it is over by our clock and not yet by theirs", async () => {
    const end = NOW + 120;
    vpt = () => plan(end);
    await account();
    now = end;
    vpt = () => plan(end, { checked_at: end - 1 });
    expect((await account()).access).toBe(false);
    now += 60;
    vpt = () => plan(end + DAY, { in_renewal_buffer: true });
    expect((await account()).access).toBe(true);
  });

  it("takes a 404 for switched off over there: quiet, and asked again an hour later", async () => {
    vpt = () => new Response("", { status: 404 });
    expect((await account()).access).toBe(false);
    now += HOUR - 1;
    await account();
    expect(asked).toHaveLength(1);
    now += 1;
    vpt = () => plan(now + DAY);
    expect((await account()).access).toBe(true);
    expect(log).toEqual([]);
  });

  it("asks again within a day, at the end, and about a renewal on its way every half hour", async () => {
    await account();
    now += DAY - 1;
    await account();
    expect(asked).toHaveLength(1);
    now += 1;
    vpt = () => plan(now + 2 * HOUR);
    await account();
    expect(asked).toHaveLength(2);
    now += 2 * HOUR;
    vpt = () => plan(NOW + 2 * DAY, { in_renewal_buffer: true });
    expect((await account()).access).toBe(true);
    expect(asked).toHaveLength(3);
    now += HOUR / 2;
    vpt = () => none();
    expect((await account()).access).toBe(false);
  });

  it("asks again after a sign-in and when someone looks for what they paid", async () => {
    vpt = () => none();
    expect((await account()).access).toBe(false);
    now += 1;
    vpt = () => plan(now + DAY);
    expect((await account()).access).toBe(false);
    await accountHooks(env, deps()).afterSignIn(userId);
    expect((await account()).access).toBe(true);
    vpt = () => none({ checked_at: now + 1 });
    now += 10;
    env.REVENUECAT_SECRET_KEY = undefined;
    vi.spyOn(Billing.prototype, "refresh").mockResolvedValue([]);
    expect(await (await send("/api/billing/refresh", { method: "POST", headers: { origin: SITE } })).json()).toMatchObject({ access: false });
  });
});

describe("an early end", () => {
  const hash = hashOf(EMAIL);
  it("closes at once, and a later answer opens again", async () => {
    await account();
    vpt = () => { throw new TypeError("down"); };
    now += 100;
    expect(await (await revoke({ email_hash: hash, revoked_at: now })).json()).toEqual({ received: true });
    expect((await account()).access).toBe(false);
    expect(await (await send("/")).text()).toContain("front page");
    now += 60;
    vpt = () => plan(now + DAY);
    expect((await account()).access).toBe(true);
  });
  it("isn't undone by an answer from before it, whichever arrives first, even for someone new", async () => {
    const before = now;
    vpt = async () => {
      expect((await revoke({ email_hash: hash, revoked_at: now })).status).toBe(200);
      return plan(now + DAY, { checked_at: before });
    };
    expect((await account()).access).toBe(false);
    now += 10;
    vpt = () => plan(now + DAY, { checked_at: before });
    expect((await account()).access).toBe(false);
    vpt = () => plan(now + DAY);
    expect((await account()).access).toBe(true);
  });
  it("doesn't undo a later answer when it comes late or twice, but has it asked again", async () => {
    now += 100;
    await account();
    for (let i = 0; i < 2; i++) await revoke({ email_hash: hash, revoked_at: now - 50 });
    expect((await account()).access).toBe(true);
    expect(asked).toHaveLength(2);
  });
  it("keeps what another plan still gives, to its last second, without an answer from Vacation Price Tracker", async () => {
    expect((await account()).bundledUntil).toBe(NOW + 10 * DAY);
    now += 60;
    vpt = () => { throw new Error("down"); };
    const end = NOW + 600;
    expect((await revoke({ email_hash: hashOf(EMAIL), revoked_at: now, access_until: end })).status).toBe(200);
    expect(await account()).toMatchObject({ access: true, bundledUntil: end });
    now = end - 1;
    expect(await account()).toMatchObject({ access: true, bundledUntil: end });
    for (const at of [end, end + 1]) {
      now = at;
      expect((await account()).access).toBe(false);
    }
  });
  it("is never made longer by news of a sooner end, or by an answer from before it", async () => {
    vpt = () => plan(NOW + 600);
    await account();
    now += 10;
    await revoke({ email_hash: hashOf(EMAIL), revoked_at: now, access_until: NOW + DAY });
    vpt = () => plan(NOW + 10 * DAY, { checked_at: now });
    expect((await account()).bundledUntil).toBe(NOW + 600);
    // It renewed since.
    now += MINUTE;
    expect((await account()).bundledUntil).toBe(NOW + 10 * DAY);
    // Late and twice: the answer above already knew.
    await revoke({ email_hash: hashOf(EMAIL), revoked_at: now - 30, access_until: NOW + 300 });
    expect((await account()).bundledUntil).toBe(NOW + 10 * DAY);
    // Ended for good stays ended, whichever arrives first.
    now += 10;
    await revoke({ email_hash: hashOf(EMAIL), revoked_at: now });
    await revoke({ email_hash: hashOf(EMAIL), revoked_at: now - 1, access_until: NOW + DAY });
    vpt = () => { throw new Error("down"); };
    expect((await account()).access).toBe(false);
  });
  it("gives nobody anything by itself", async () => {
    vpt = () => none();
    await account();
    now += 10;
    vpt = () => { throw new Error("down"); };
    await revoke({ email_hash: hashOf(EMAIL), revoked_at: now, access_until: now + DAY });
    expect((await account()).access).toBe(false);
  });
  it("keeps an older answer from replacing a newer one", async () => {
    now += 100;
    vpt = () => none();
    await account();
    d1.sqlite.exec("UPDATE included_access SET next_check_at = 0");
    vpt = () => plan(now + DAY, { checked_at: now - 50 });
    expect((await account()).access).toBe(false);
  });
  it("lets the answer that closes count, of two from the same second", async () => {
    const [no, yes] = [() => none(), () => plan(now + DAY)];
    for (const both of [[no, yes], [yes, no]]) {
      now += 1;
      for (const answer of both) {
        vpt = answer;
        d1.sqlite.exec("UPDATE included_access SET next_check_at = 0");
        await account();
      }
      env.INCLUDED_PRO = "off";
      expect((await account()).access).toBe(false);
      env.INCLUDED_PRO = "on";
    }
  });
  it("lets the sooner end count, of two from the same second", async () => {
    for (const both of [[HOUR, DAY], [DAY, HOUR]]) {
      now += 1;
      for (const lasts of both) {
        vpt = () => plan(now + lasts);
        d1.sqlite.exec("UPDATE included_access SET next_check_at = 0");
        await account();
      }
      expect((await account()).bundledUntil).toBe(now + HOUR);
    }
  });
  it("is taken only from Vacation Price Tracker, and only when it makes sense", async () => {
    await account();
    const good = { email_hash: hash, revoked_at: now };
    for (const auth of ["wrong", TOKEN + "x", KEY]) expect((await revoke(good, auth)).status).toBe(401);
    expect((await send("/internal/v1/vpt-entitlement-revoked", { method: "POST", body: JSON.stringify(good) })).status).toBe(401);
    expect((await send("/internal/v1/vpt-entitlement-revoked", { headers: { authorization: `Bearer ${TOKEN}` } })).status).toBe(404);
    for (const body of ["", "null", "[]", "x".repeat(2_000), {}, { ...good, email_hash: EMAIL }, { ...good, email_hash: hash.toUpperCase() }, { ...good, revoked_at: String(now) }, { ...good, revoked_at: now * 1000 }, { ...good, revoked_at: now + HOUR }, { ...good, access_until: String(now) }, { ...good, access_until: 0 }, { ...good, access_until: now * 1000 }]) expect((await revoke(body)).status, JSON.stringify(body)).toBe(400);
    expect((await account()).access).toBe(true);
    // One about somebody we don't know says the same, and nothing of who is here.
    expect((await revoke({ ...good, email_hash: hashOf("b@gmail.com") })).status).toBe(200);
  });
  it("reaches the Worker and never the site's files", async () => {
    expect(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8")).toMatch(/"run_worker_first": \[.*"\/internal\/\*"/);
    const file = vi.fn(async () => new Response("a file"));
    for (const path of ["/internal/v1/vpt-entitlement-revoked", "/internal/other"]) expect((await worker.fetch(new Request(SITE + path, { method: "POST" }), { ASSETS: { fetch: file } } as never, { waitUntil: () => {} })).status).toBe(404);
    expect(file).not.toHaveBeenCalled();
  });
});

describe("whose it is", () => {
  it("counts only an address that Google or Apple still vouches for", async () => {
    const hidden = await person("a1", null, "apple");
    token = hidden.token;
    expect((await account()).access).toBe(false);
    expect(asked).toEqual([]);
  });
  it("goes with an address that changed hands, and with a deleted account", async () => {
    await account();
    const old = token;
    vpt = (hash) => (hash === hashOf(EMAIL) ? plan(now + DAY) : none());
    // Google gave the address to somebody new.
    ({ id: userId, token } = await person("g2", EMAIL));
    expect((await account()).access).toBe(true);
    token = old;
    expect((await account()).access).toBe(false);
    expect(d1.sqlite.prepare("SELECT user_id FROM included_access").all()).toEqual([{ user_id: userId }]);
    await new AccountStore(d1.db).remove(userId);
    expect(d1.sqlite.prepare("SELECT * FROM included_access").all()).toEqual([]);
  });
  it("asks about each address once and takes the longer one", async () => {
    await new AccountStore(d1.db).signIn({ provider: "apple", subject: "a1", email: EMAIL, trustedEmail: EMAIL, appleToken: null }, null, now);
    d1.sqlite.exec("UPDATE identities SET trusted_email = 'two@example.com' WHERE provider = 'apple'");
    vpt = (hash) => plan(now + (hash === hashOf(EMAIL) ? 1 : 2) * DAY);
    expect((await account()).bundledUntil).toBe(now + 2 * DAY);
    expect(asked).toHaveLength(2);
  });
});

describe("beside what someone has here", () => {
  it("doesn't ask while their own access lasts, and never adds a day to either", async () => {
    own(now + DAY);
    expect(await account()).toMatchObject({ access: true, until: now + DAY });
    expect(asked).toEqual([]);
    now += DAY;
    vpt = () => plan(now + 100);
    expect(await account()).toMatchObject({ access: true, until: null, bundledUntil: now + 100 });
    now += 100;
    vpt = () => none();
    expect((await account()).access).toBe(false);
  });
  it("is shown beside their own where everything is asked for", async () => {
    own(now + 20 * DAY);
    const all = async () => (await (await send("/api/account", { headers: { "x-pinpoints-ask": "all" } })).json()) as object;
    expect(await all()).toMatchObject({ until: now + 20 * DAY, bundledUntil: now + 10 * DAY });
    await all();
    expect(asked).toHaveLength(1);
  });
  it("leaves their own alone when the included one ends early or can't be looked up", async () => {
    await account();
    own(now + 20 * DAY);
    expect(await account()).toMatchObject({ until: now + 20 * DAY, bundledUntil: now + 10 * DAY });
    await revoke({ email_hash: hashOf(EMAIL), revoked_at: now });
    d1.sqlite.exec("DROP TABLE included_access");
    expect(await account()).toMatchObject({ access: true, until: now + 20 * DAY });
    vi.restoreAllMocks();
    expect((await account()).access).toBe(false);
  });
  it("doesn't ask about someone who never pays", async () => {
    env.FREE_PEOPLE = EMAIL;
    expect((await account()).access).toBe(true);
    expect(asked).toEqual([]);
  });
});

it("gives it to an iPhone app that ends it on time, and leaves older ones as they were", async () => {
  const app = await new AccountStore(d1.db).startSession(userId, now, "app.");
  const headers = { authorization: `Bearer ${app}` };
  const old = (await (await send("/api/account", { headers })).json()) as object;
  expect(old).toMatchObject({ access: false });
  expect(old).not.toHaveProperty("bundledUntil");
  const server = makeServer(SITE, ((url: string, init: RequestInit) => send(url.slice(SITE.length), init)) as typeof fetch, () => now);
  expect(await server.account(app)).toMatchObject({ access: true, bundledUntil: now + 10 * DAY });
});

describe("every hour", () => {
  it("finds them by the index, not by reading everyone", () => {
    const sql = /"(SELECT user_id FROM included_access WHERE [^"]+)"/.exec(readFileSync(new URL("../src/billing/included.ts", import.meta.url), "utf8"))![1]!;
    expect(JSON.stringify(d1.sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(now, 5))).toContain("included_access_next");
  });
  it("asks about those who have it, renewals first, and no more than five", async () => {
    vpt = (hash) => plan(now + 10 * DAY, { in_renewal_buffer: hash === hashOf("h6@gmail.com") });
    for (let i = 0; i < 7; i++) { token = (await person(`h${i}`, `h${i}@gmail.com`)).token; await account(); }
    vpt = () => none();
    token = (await person("x", "x@gmail.com")).token;
    await account();
    now += DAY;
    asked = [];
    await hourly(env, deps());
    expect(asked).toHaveLength(5);
    expect(asked[0]!.hash).toBe(hashOf("h6@gmail.com"));
    await hourly(env, deps());
    await hourly(env, deps());
    expect(asked).toHaveLength(7);
    expect(asked.map((a) => a.hash)).not.toContain(hashOf("x@gmail.com"));
  });
  it("finds an early end that nobody told us about", async () => {
    await account();
    now += DAY;
    vpt = () => none();
    await hourly(env, deps());
    env.INCLUDED_PRO = "off";
    expect((await account()).access).toBe(false);
  });
});
