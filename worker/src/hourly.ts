// What runs every hour: ask about payments nobody has asked about for a day, send waiting emails and
// count. A run on Cloudflare's free plan can make 50 requests to other servers. At worst this makes 49:
// 2 to Stripe for its products, 24 to RevenueCat, 3 for each of 5 emails, and 8 lines to Axiom.
import { accountsConfig } from "./accounts/config.ts";
import { reason } from "./accounts/http.ts";
import type { Log } from "./axiom.ts";
import { Billing } from "./billing/access.ts";
import { type BillingEnv, billingConfig } from "./billing/config.ts";
import { logUsage } from "./usage.ts";

/** 24 an hour reaches 576 subscribers a day. The rest are asked about when they open Pinpoints. */
const CHECKS = 24;
const AT_ONCE = 5;
const EMAILS = 5;
const HOUR = 3_600;
const DAY = 24 * HOUR;

export async function hourly(env: BillingEnv, deps: { fetch: typeof fetch; now: () => number; clock: () => number; log: Log }): Promise<void> {
  try {
    const accounts = accountsConfig(env);
    if (!accounts) return;
    const now = deps.now();
    const billing = new Billing(accounts, billingConfig(env, accounts), deps);

    const due = billing.config.revenueCat ? await billing.store.unchecked(now - DAY, now, CHECKS) : [];
    let failed = 0;
    let error = "";
    for (let i = 0; i < due.length; i += AT_ONCE) {
      const some = due.slice(i, i + AT_ONCE);
      const results = await Promise.allSettled(some.map((id) => billing.refresh(id, now)));
      const bad = some.filter((_, n) => results[n]!.status === "rejected");
      for (const r of results) if (r.status === "rejected") error = reason(r.reason);
      failed += bad.length;
      // Behind the others, or a few that always fail would keep the rest waiting for good.
      for (const id of bad) await billing.store.askLater(id, now - DAY + HOUR);
      // RevenueCat is down.
      if (bad.length === some.length && some.length > 1) break;
    }
    if (failed) deps.log(JSON.stringify({ event: "subscription_check_failed", accounts: failed, error }));

    if (billing.config.mail) for (const notice of await billing.store.waiting(EMAILS)) await billing.send(notice, now);
    const waiting = await billing.store.waitingCount();
    if (waiting) deps.log(JSON.stringify({ event: billing.config.mail ? "emails_waiting" : "email_misconfigured", waiting }));

    await logUsage(accounts.db, deps.log, now);
  } catch (err) {
    deps.log(JSON.stringify({ event: "hourly_failed", error: reason(err) }));
  }
}
