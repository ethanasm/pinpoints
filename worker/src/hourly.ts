// What runs every hour: finish withdrawals that failed halfway, ask about payments nobody has asked
// about for a day, the same for access that comes with Vacation Price Tracker, keep Stripe's billing page as it should be, send reminders and other waiting emails, and count.
import { accountsConfig } from "./accounts/config.ts";
import { reason } from "./accounts/http.ts";
import type { Log } from "./axiom.ts";
import { Billing, MAX_TRIES } from "./billing/access.ts";
import { type BillingEnv, billingConfig } from "./billing/config.ts";
import { logUsage } from "./usage.ts";

/**
 * A run on Cloudflare's free plan can make 50 requests to other servers. This keeps 10 for the log
 * lines, and starts a piece of work only when there is room for most of it.
 */
const REQUESTS = 40;
/** A withdrawal takes 10: the payment, refund, cancellation, invoices, RevenueCat twice, Stripe's products twice, its subscriptions and the email. */
const WITHDRAWALS = 1;
/** Purchases that RevenueCat hasn't heard of. Each takes up to 4: ending a refunded one, and three tries. */
const UNTOLD = 2;
/**
 * At most this many. When nothing else is waiting, someone who pays on the website takes two requests, RevenueCat and Stripe, so a run
 * reaches 15 of those, or 10 after a withdrawal: at least 240 a day. The rest are asked about when they open Pinpoints.
 */
const CHECKS = 20;
const CHECKS_UNTIL = 26;
const AT_ONCE = 5;
/** Each takes 3 to 5. The billing page's settings take 1 before them, or 2 when they were wrong. */
const EMAILS = 4;
const EMAIL_REQUESTS = 5;
/** People whose access comes with Vacation Price Tracker. One or two requests each. The rest wait an hour, or are asked about when they open Pinpoints. */
const INCLUDED = 5;
const HOUR = 3_600;
const DAY = 24 * HOUR;

export async function hourly(env: BillingEnv, deps: { fetch: typeof fetch; now: () => number; clock: () => number; wait?: (ms: number) => Promise<void>; log: Log }): Promise<void> {
  try {
    const accounts = accountsConfig(env);
    if (!accounts) return;
    const now = deps.now();
    let used = 0;
    const counted = (async (url: string, init?: RequestInit) => {
      if (used >= REQUESTS) throw new Error("no requests left in this run");
      used++;
      return deps.fetch(url, init);
    }) as typeof fetch;
    const billing = new Billing(accounts, billingConfig(env, accounts), { ...deps, fetch: counted });

    if (billing.stripe) for (const w of await billing.store.unfinished(WITHDRAWALS, MAX_TRIES)) {
      await billing.finish(w, now).catch((err: unknown) => deps.log(JSON.stringify({ event: "withdrawal_failed", error: reason(err) })));
    }
    await billing.store.forgetWithdrawals();
    if (billing.stripe) for (const u of await billing.store.untold(UNTOLD)) {
      await billing.tellOf(u.userId, u.subscription).catch((err: unknown) => deps.log(JSON.stringify({ event: "purchase_untold", error: reason(err) })));
    }

    const due = billing.config.revenueCat ? await billing.store.unchecked(now - DAY, now, CHECKS) : [];
    let failed = 0;
    let error = "";
    for (let i = 0; i < due.length && used < CHECKS_UNTIL; i += AT_ONCE) {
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

    if (billing.stripe) try {
      if (await billing.stripe.keepPortal()) deps.log(JSON.stringify({ event: "portal_settings_put_back" }));
    } catch (err) {
      deps.log(JSON.stringify({ event: "portal_settings_failed", error: reason(err) }));
    }

    if (billing.stripe) await billing.remind(now);
    if (billing.config.mail) for (const notice of await billing.store.waiting(EMAILS)) if (used <= REQUESTS - EMAIL_REQUESTS) await billing.send(notice, now);
    const waiting = await billing.store.waitingCount();
    if (waiting) deps.log(JSON.stringify({ event: billing.config.mail ? "emails_waiting" : "email_misconfigured", waiting }));

    if (env.INCLUDED_PRO === "on" && !billing.config.included) deps.log(JSON.stringify({ event: "included_misconfigured" }));
    await billing.checkIncluded(now, INCLUDED, () => used <= REQUESTS - 2)
      .catch((err: unknown) => deps.log(JSON.stringify({ event: "included_check_failed", error: reason(err) })));

    await logUsage(accounts.db, deps.log, now);
  } catch (err) {
    deps.log(JSON.stringify({ event: "hourly_failed", error: reason(err) }));
  }
}
