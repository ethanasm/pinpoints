// The same site behind its doors: closed to all but invited people, as it is live, with payment off, when the map is open to
// everyone, and with the free map, when it is open and some of it is for those who pay.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccountStore } from "../src/accounts/store.ts";
import worker from "../src/index.ts";
import { testD1 } from "./d1.ts";

const SITE = "https://pinpoints.example";
const FILES: Record<string, string> = { "/": '<html lang="en">the map</html>', "/account": "the front page", "/data/app.json": "{}" };
const assets = { fetch: async (request: Request) => { const body = FILES[new URL(request.url).pathname]; return new Response(body ?? "not found", { status: body === undefined ? 404 : 200 }); } };
const closed = () => ({ ASSETS: assets, BILLING_MODE: "live", OPEN_TO_EVERYONE: "off", TEST_PEOPLE: "a@example.com", ACCOUNTS: testD1().db, ACCOUNTS_SECRET: "s".repeat(32), GOOGLE_CLIENT_ID: "g", GOOGLE_CLIENT_SECRET: "g", BILLING_SERVER: SITE });
const off = () => ({ ASSETS: assets });
const free = () => ({ ...closed(), FREE_MAP: "on" });
const FREE = '<html data-free lang="en">the map</html>';
const US = { "cf-ipcountry": "US" };
const see = async (env: object, path: string, init?: RequestInit) => {
  const answer = await worker.fetch(new Request(SITE + path, init), env as never, { waitUntil: () => {} });
  return { status: answer.status, body: await answer.text(), cache: answer.headers.get("cache-control") };
};

/** A session of someone who was invited, as a cookie. */
const signIn = async (db: ReturnType<typeof closed>["ACCOUNTS"]) => {
  const store = new AccountStore(db);
  const now = Math.floor(Date.now() / 1000);
  const { userId } = await store.signIn({ provider: "google", subject: "g", email: "a@example.com", trustedEmail: "a@example.com", appleToken: null }, null, now);
  return `__Host-pp-session=${await store.startSession(userId, now)}`;
};

beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); });

it("shows a visitor the front page while it is closed, and the map with payment off", async () => {
  for (const path of ["/", "/?fly=SFO", "/?in=maui-us-hi"]) {
    expect(await see(closed(), path), path).toMatchObject({ status: 200, body: "the front page", cache: "private, no-store" });
    expect(await see(off(), path), path).toMatchObject({ status: 200, body: FILES["/"] });
  }
  for (const env of [closed(), off()]) expect((await see(env, "/data/app.json")).body).toBe("{}");
});

it("tells a visitor nothing about anyone's account, at either door", async () => {
  const env = closed();
  const cookie = await signIn(env.ACCOUNTS);
  expect((await see(env, "/api/account", { headers: { cookie } })).body).toContain("a@example.com");
  for (const cookies of ["", "__Host-pp-session=made-up"]) {
    const { body } = await see(env, "/api/account", { headers: { cookie: cookies } });
    expect(JSON.parse(body)).toMatchObject({ signedIn: false });
    expect(body).not.toMatch(/example\.com|identities|subscriptions/);
  }
  expect(await see(off(), "/api/account", { headers: { cookie } })).toMatchObject({ status: 404, body: "" });
});

describe("the free map", () => {
  it("is off on the live site, and with anything but on", async () => {
    expect(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8")).toMatch(/"FREE_MAP": "off"/);
    for (const FREE_MAP of [undefined, "", "off", "true", "ON"]) {
      const env = { ...closed(), FREE_MAP };
      for (const headers of [US, { ...US, cookie: await signIn(env.ACCOUNTS) }]) expect((await see(env, "/", { headers })).body, FREE_MAP).toBe("the front page");
    }
  });

  it("shows everyone the map, and marks it for those without Pro", async () => {
    const env = free();
    const cookie = await signIn(env.ACCOUNTS);
    for (const path of ["/", "/?fly=SFO"]) {
      expect(await see(env, path, { headers: US })).toEqual({ status: 200, body: FREE, cache: "private, no-store" });
      expect((await see(env, path, { headers: { ...US, cookie } })).body).toBe(FREE);
    }
    expect((await see({ ...env, FREE_PEOPLE: "a@example.com" }, "/", { headers: { ...US, cookie } })).body).toBe(FILES["/"]);
    // Google's panel is still asked about first where it has to be.
    expect((await see(env, "/", { headers: { "cf-ipcountry": "DE" } })).body).toBe('<html data-free data-ask-google lang="en">the map</html>');
  });

  it("doesn't change who has access or what a visitor is told, and tells an account that the map is open", async () => {
    const env = free();
    const cookie = await signIn(env.ACCOUNTS);
    const same = { ...env, FREE_MAP: "off" };
    expect(await see(env, "/api/account", { headers: US })).toEqual(await see(same, "/api/account", { headers: US }));
    const mine = async (e: typeof env) => JSON.parse((await see(e, "/api/account", { headers: { ...US, cookie } })).body) as object;
    expect(await mine(env)).toEqual({ ...await mine(same), freeMap: true });
    expect(await mine(env)).toMatchObject({ access: false });
    expect(JSON.parse((await see(env, "/api/account")).body)).toMatchObject({ signedIn: false, open: false });
  });

  it("never looks at the accounts for a visitor, and stays when they can't be read", async () => {
    const broken = { prepare: () => { throw new Error("down"); }, batch: () => { throw new Error("down"); } };
    const log = vi.mocked(console.error);
    expect((await see({ ...free(), ACCOUNTS: broken }, "/", { headers: US })).body).toBe(FREE);
    expect(log).not.toHaveBeenCalled();
    const headers = { ...US, cookie: "__Host-pp-session=t" };
    // Someone who was signed in may have paid, and the page can tell.
    expect(await see({ ...free(), ACCOUNTS: broken }, "/", { headers })).toMatchObject({ status: 200, body: '<html data-free data-unchecked lang="en">the map</html>' });
    expect(log.mock.calls.flat().join()).toContain("page_failed");
    expect(await see({ ...closed(), ACCOUNTS: broken }, "/", { headers })).toMatchObject({ status: 503 });
  });
});
