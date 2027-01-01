// The same site behind its two doors: closed to all but invited people, as it is live, and with payment off, when the map is open to everyone.
import { beforeEach, expect, it, vi } from "vitest";
import { AccountStore } from "../src/accounts/store.ts";
import worker from "../src/index.ts";
import { testD1 } from "./d1.ts";

const SITE = "https://pinpoints.example";
const FILES: Record<string, string> = { "/": "the map", "/account": "the front page", "/data/app.json": "{}" };
const assets = { fetch: async (request: Request) => { const body = FILES[new URL(request.url).pathname]; return new Response(body ?? "not found", { status: body === undefined ? 404 : 200 }); } };
const closed = () => ({ ASSETS: assets, BILLING_MODE: "live", OPEN_TO_EVERYONE: "off", TEST_PEOPLE: "a@example.com", ACCOUNTS: testD1().db, ACCOUNTS_SECRET: "s".repeat(32), GOOGLE_CLIENT_ID: "g", GOOGLE_CLIENT_SECRET: "g", BILLING_SERVER: SITE });
const off = () => ({ ASSETS: assets });
const see = async (env: object, path: string, init?: RequestInit) => {
  const answer = await worker.fetch(new Request(SITE + path, init), env as never, { waitUntil: () => {} });
  return { status: answer.status, body: await answer.text(), cache: answer.headers.get("cache-control") };
};

beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); });

it("shows a visitor the front page while it is closed, and the map with payment off", async () => {
  for (const path of ["/", "/?fly=SFO", "/?in=maui-us-hi"]) {
    expect(await see(closed(), path), path).toMatchObject({ status: 200, body: "the front page", cache: "private, no-store" });
    expect(await see(off(), path), path).toMatchObject({ status: 200, body: "the map" });
  }
  for (const env of [closed(), off()]) expect((await see(env, "/data/app.json")).body).toBe("{}");
});

it("tells a visitor nothing about anyone's account, at either door", async () => {
  const env = closed();
  const store = new AccountStore(env.ACCOUNTS);
  const now = Math.floor(Date.now() / 1000);
  const { userId } = await store.signIn({ provider: "google", subject: "g", email: "a@example.com", trustedEmail: "a@example.com", appleToken: null }, null, now);
  const cookie = `__Host-pp-session=${await store.startSession(userId, now)}`;
  expect((await see(env, "/api/account", { headers: { cookie } })).body).toContain("a@example.com");
  for (const cookies of ["", "__Host-pp-session=made-up"]) {
    const { body } = await see(env, "/api/account", { headers: { cookie: cookies } });
    expect(JSON.parse(body)).toMatchObject({ signedIn: false });
    expect(body).not.toMatch(/example\.com|identities|subscriptions/);
  }
  expect(await see(off(), "/api/account", { headers: { cookie } })).toMatchObject({ status: 404, body: "" });
});
