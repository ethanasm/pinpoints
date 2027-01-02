// The Worker behind the site once it leaves GitHub Pages. Without BILLING_MODE it only serves files,
// so the site can move first and payment can be switched on later.
import { handleAccounts } from "./accounts/routes.ts";
import { type AxiomEnv, createLog } from "./axiom.ts";
import type { BillingEnv } from "./billing/config.ts";
import { handleIncluded } from "./billing/included.ts";
import { accountHooks, handleBilling } from "./billing/routes.ts";
import { handlePage } from "./gate.ts";
import { hourly } from "./hourly.ts";
import { secured } from "./https.ts";

interface Env extends BillingEnv, AxiomEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

interface Context {
  waitUntil(work: Promise<unknown>): void;
}

const deps = (env: Env, context: Context) => ({
  fetch: ((url, init) => fetch(url, init)) as typeof fetch,
  now: () => Math.floor(Date.now() / 1000),
  clock: () => Date.now(),
  log: createLog(env, { fetch: (url, init) => fetch(url, init), waitUntil: (sent) => context.waitUntil(sent) }),
});

export default {
  async fetch(request: Request, env: Env, context: Context): Promise<Response> {
    const https = secured(request.url);
    if (https) return new Response(null, { status: 308, headers: { location: https } });
    const own = deps(env, context);
    return (await handleAccounts(request, env, { fetch: own.fetch, log: own.log, ...accountHooks(env, { log: own.log }) }))
      ?? (await handleBilling(request, env, { log: own.log }))
      ?? (await handleIncluded(request, env, own))
      ?? (await handlePage(request, env, { ...own, file: (path) => env.ASSETS.fetch(new Request(new URL(path, request.url))) }))
      ?? (/^\/(api|internal)\//.test(new URL(request.url).pathname) ? new Response(null, { status: 404 }) : env.ASSETS.fetch(request));
  },
  async scheduled(_event: unknown, env: Env, context: Context): Promise<void> {
    await hourly(env, deps(env, context));
  },
};
