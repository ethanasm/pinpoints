// The iPhone app's own code against the real server, so that the two can't drift apart.
import { generateKeyPairSync } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import { applePurchases } from "../../mobile/src/pay/pass.ts";
import { makeServer } from "../../mobile/src/pay/server.ts";
import { handleAccounts } from "../src/accounts/routes.ts";
import { seal, sha256 } from "../src/accounts/crypto.ts";
import { AccountStore } from "../src/accounts/store.ts";
import { accountHooks, handleBilling } from "../src/billing/routes.ts";
import type { BillingEnv } from "../src/billing/config.ts";
import { testD1 } from "./d1.ts";

const SITE = "https://pinpoints.example";
const NOW = 1_800_000_000;
let env: BillingEnv;
beforeEach(() => {
  env = { BILLING_MODE: "test", TEST_PEOPLE: "*", ACCOUNTS: testD1().db, ACCOUNTS_SECRET: "s".repeat(32), GOOGLE_CLIENT_ID: "g", GOOGLE_CLIENT_SECRET: "g" };
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const server = () => makeServer(SITE, (async (url: string, init: RequestInit) => {
  const request = () => new Request(url, init);
  const now = () => NOW;
  return await handleAccounts(request(), env, { ...accountHooks(env, { now }), now }) ?? await handleBilling(request(), env, { now }) ?? new Response("{}", { status: 404 });
}) as typeof fetch, () => NOW);

it("signs in, reads the account, signs out and deletes, as the app does it", async () => {
  const { userId } = await new AccountStore(env.ACCOUNTS!).signIn({ provider: "google", subject: "g1", email: "a@example.com", trustedEmail: null, appleToken: null }, null, NOW);
  const code = async () => seal(env.ACCOUNTS_SECRET!, JSON.stringify({ app: await sha256("v"), userId, expiresAt: NOW + 60 }));
  expect(await server().trade("google", await code(), "another")).toBeNull();
  const token = (await server().trade("google", await code(), "v")) as string;
  expect(await server().account(token)).toEqual({ at: NOW, id: userId, access: false, free: false, subscriptions: [], identities: [{ provider: "google", email: "a@example.com" }] });
  await server().signOut(token);
  expect(await server().account(token)).toBeNull();
  const again = (await server().trade("google", await code(), "v")) as string;
  await server().remove(again);
  expect(await server().account(again)).toBeNull();
});

it("tells the app when someone isn't invited yet", async () => {
  const key = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  Object.assign(env, { TEST_PEOPLE: "a@example.com", APPLE_TEAM_ID: "T", APPLE_KEY_ID: "K", APPLE_PRIVATE_KEY: key, APPLE_WEB_CLIENT_ID: "me.example.web" });
  const nonce = await sha256("v");
  const as = (email: string) => makeServer(SITE, (async (url: string, init: RequestInit) => handleAccounts(new Request(url, init), env, {
    now: () => NOW,
    fetch: (async (_: string, { body }: RequestInit) => {
      const claims = { iss: "https://appleid.apple.com", aud: new URLSearchParams(String(body)).get("client_id"), exp: NOW + 600, nonce, sub: email, email, email_verified: true };
      return Response.json({ id_token: `x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.y`, refresh_token: "r" });
    }) as unknown as typeof fetch,
  })) as unknown as typeof fetch, () => NOW);
  expect(await as("b@example.com").trade("apple", "c", "v")).toBe(false);
  expect(await as("a@example.com").trade("apple", "c", "v")).toEqual(expect.any(String));
});

it("lists a subscription the way the app's own list has it", async () => {
  const [apple] = applePurchases([{ store: "APP_STORE", productIdentifier: "pinpoints_yearly", expiresDate: new Date((NOW + 86_400) * 1000).toISOString(), refundedAt: null, billingIssuesDetectedAt: null, unsubscribeDetectedAt: null, periodType: "TRIAL" }], NOW).subscriptions;
  const { userId } = await new AccountStore(env.ACCOUNTS!).signIn({ provider: "google", subject: "g1", email: null, trustedEmail: null, appleToken: null }, null, NOW);
  vi.spyOn((await import("../src/billing/store.ts")).BillingStore.prototype, "subscriptions").mockResolvedValue([{
    store: "app_store", productId: "pinpoints_yearly", isTrial: true, expiresAt: NOW + 86_400, willRenew: true, problemSince: null, checkedAt: NOW,
  } as never]);
  const token = await new AccountStore(env.ACCOUNTS!).startSession(userId, NOW);
  const account = await server().account(token);
  expect(account).toMatchObject({ access: true, subscriptions: [apple] });
});

it("never signs anyone out while payment is switched off", async () => {
  env.BILLING_MODE = "off";
  await expect(server().account("t")).rejects.toThrow("404");
});
