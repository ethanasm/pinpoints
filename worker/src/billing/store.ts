// Subscriptions, used trials and the emails still to send, in D1.
import { mac } from "../accounts/crypto.ts";
import type { Database } from "../accounts/d1.ts";

export type Store = "app_store" | "stripe";

export interface Subscription {
  store: Store;
  sandbox: boolean;
  productId: string;
  isTrial: boolean;
  periodStartedAt: number;
  expiresAt: number;
  /** When the payment that is failing now first failed. */
  problemSince: number | null;
  willRenew: boolean;
  /** This and the next two are known only when it comes from a store. */
  refundedAt?: number | null;
  /** When it was cancelled. */
  cancelledAt?: number | null;
  /** When the first period of all began. */
  startedAt?: number | null;
}

/** An email to send. `key` keeps it to one. */
export interface Notice {
  key: string;
  kind: "withdrawn" | "cancelled" | "charged" | "renews";
  aboutAt: number;
  endsAt: number | null;
}

export interface Withdrawn {
  subscription: string;
  userId: string;
  at: number;
  /** What to give back. Null when nothing had been paid. */
  invoice: string | null;
  amount: number | null;
  currency: string | null;
  /** 1 when something was paid, and the time to get it back is over. */
  tooLate: number;
  email: string | null;
  tries: number;
  endedAt: number | null;
  /** Set from the start when there is nothing to give back. */
  refundedAt: number | null;
  /** When RevenueCat was told that all of it is done. */
  toldAt: number | null;
}
const WITHDRAWN = "subscription, user_id AS userId, at, invoice, amount, currency, too_late AS tooLate, email, tries, ended_at AS endedAt, refunded_at AS refundedAt, told_at AS toldAt";

export interface Waiting extends Notice {
  userId: string;
  tries: number;
  email: string | null;
  body: string | null;
}

export interface Saved extends Subscription {
  checkedAt: number;
}

interface Row {
  store: Store;
  sandbox: number;
  product_id: string;
  is_trial: number;
  period_started_at: number;
  expires_at: number;
  problem_since: number | null;
  will_renew: number;
  checked_at: number;
}

export class BillingStore {
  constructor(private readonly db: Database, private readonly secret: string, private readonly mode: "test" | "live") {}

  async exists(userId: string): Promise<boolean> {
    return (await this.db.prepare("SELECT 1 AS found FROM users WHERE id = ?").bind(userId).first()) !== null;
  }

  async isFree(userId: string): Promise<boolean> {
    return (await this.db.prepare("SELECT free FROM users WHERE id = ?").bind(userId).first<number>("free")) === 1;
  }

  /** Every address this account signs in with. One may since have passed to somebody else, so it opens nothing. */
  async emails(userId: string): Promise<string[]> {
    const { results } = await this.db.prepare("SELECT email FROM identities WHERE user_id = ? AND email IS NOT NULL").bind(userId).all<{ email: string }>();
    return results.map((r) => r.email);
  }

  /** The addresses that Google or Apple vouched for when this person signed in. */
  async verifiedEmails(userId: string): Promise<string[]> {
    const { results } = await this.db.prepare("SELECT trusted_email FROM identities WHERE user_id = ? AND trusted_email IS NOT NULL").bind(userId).all<{ trusted_email: string }>();
    return results.map((r) => r.trusted_email);
  }

  async subscriptions(userId: string): Promise<Saved[]> {
    const { results } = await this.db.prepare("SELECT * FROM subscriptions WHERE user_id = ? ORDER BY expires_at DESC").bind(userId).all<Row>();
    return results
      .map((r) => ({
        store: r.store, sandbox: r.sandbox === 1, productId: r.product_id, isTrial: r.is_trial === 1, periodStartedAt: r.period_started_at,
        expiresAt: r.expires_at, problemSince: r.problem_since, willRenew: r.will_renew === 1, checkedAt: r.checked_at,
      }))
      .filter((s) => !(this.mode === "live" && s.sandbox && s.store === "stripe"));
  }

  /** How many other accounts are open through a test purchase that began later, but not after `latest`. One that renews stays open for `renewal` seconds more, as in `openUntil`. */
  async newerTests(userId: string, startedAt: number, now: number, latest: number, renewal: number): Promise<number> {
    return (await this.db.prepare(
      `SELECT COUNT(*) AS n FROM subscriptions WHERE sandbox = 1 AND store = 'app_store' AND user_id <> ?1
       AND expires_at + (CASE WHEN will_renew = 1 AND problem_since IS NULL THEN ?2 ELSE 0 END) > ?3
       AND period_started_at <= ?4 AND (period_started_at > ?5 OR (period_started_at = ?5 AND user_id > ?1))`).bind(userId, renewal, now, latest, startedAt).first<number>("n")) ?? 0;
  }

  /**
   * Saves what the stores said when asked at `readAt`, and notes any trial. `missing` are stored rows
   * it left out, which stay as they are and are only marked as checked, and `moved` are ones that now belong to another account. A
   * row saved from a later answer is left alone, which is why a moved one is ended and not deleted.
   */
  async save(userId: string, o: { found: Subscription[]; missing: Subscription[]; moved: Subscription[]; notices: Notice[] }, now: number, readAt: number, checkedAt = now): Promise<void> {
    // Apple's test purchases open Pinpoints in live, but someone who only tested keeps their real trial.
    const trials = o.found.some((s) => s.isTrial && !(this.mode === "live" && s.sandbox)) ? await this.identityHashes(userId) : [];
    const change = (set: string, s: Subscription, ...values: number[]) =>
      this.db.prepare(`UPDATE subscriptions SET ${set} WHERE user_id = ? AND store = ? AND sandbox = ? AND product_id = ? AND read_at <= ?`)
        .bind(...values, userId, s.store, Number(s.sandbox), s.productId, readAt);
    const changes = [
      ...o.moved.map((s) => change("expires_at = MIN(expires_at, ?), will_renew = 0, checked_at = ?, read_at = ?", s, now, now, readAt)),
      ...o.missing.map((s) => change("checked_at = ?", s, now)),
      ...o.found.map((s) => this.db.prepare(
        `INSERT INTO subscriptions
         (user_id, store, sandbox, product_id, is_trial, period_started_at, expires_at, problem_since, will_renew, checked_at, read_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (user_id, store, sandbox) DO UPDATE SET
         product_id = excluded.product_id, is_trial = excluded.is_trial, period_started_at = excluded.period_started_at, expires_at = excluded.expires_at,
         problem_since = excluded.problem_since, will_renew = excluded.will_renew, checked_at = excluded.checked_at, read_at = excluded.read_at
         WHERE read_at <= excluded.read_at`,
      ).bind(userId, s.store, Number(s.sandbox), s.productId, Number(s.isTrial), s.periodStartedAt, s.expiresAt, s.problemSince, Number(s.willRenew), checkedAt, readAt)),
      ...trials.map((hash) => this.noteTrial(hash, now)),
      ...o.notices.map((n) => this.db.prepare("INSERT OR IGNORE INTO notices (key, user_id, kind, about_at, ends_at, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(n.key, userId, n.kind, n.aboutAt, n.endsAt, now)),
    ];
    // A batch can't be empty.
    if (changes.length) await this.db.batch(changes);
  }

  private async identityHashes(userId: string): Promise<string[]> {
    const { results } = await this.db.prepare("SELECT provider, subject FROM identities WHERE user_id = ?").bind(userId).all<{ provider: string; subject: string }>();
    return Promise.all(results.map((i) => mac(this.secret, "used trial", `${i.provider}:${i.subject}`)));
  }

  private noteTrial(hash: string, now: number) {
    return this.db.prepare("INSERT OR IGNORE INTO used_trials (identity_hash, created_at) VALUES (?, ?)").bind(hash, now);
  }

  /** Before an account goes: a sign-in added after the trial has had it too. */
  async spreadTrial(userId: string, now: number): Promise<void> {
    if (await this.trialUsed(userId)) await this.db.batch((await this.identityHashes(userId)).map((hash) => this.noteTrial(hash, now)));
  }

  /** Whether any of this account's sign-ins has had a free trial, on this account or a deleted one. */
  async trialUsed(userId: string): Promise<boolean> {
    for (const hash of await this.identityHashes(userId)) {
      if (await this.db.prepare("SELECT 1 AS found FROM used_trials WHERE identity_hash = ?").bind(hash).first()) return true;
    }
    return false;
  }

  async stripeCustomer(userId: string): Promise<string | null> {
    return this.db.prepare("SELECT stripe_customer FROM users WHERE id = ?").bind(userId).first<string>("stripe_customer");
  }

  async holderOf(customer: string): Promise<string | null> {
    return this.db.prepare("SELECT id FROM users WHERE stripe_customer = ?").bind(customer).first<string>("id");
  }

  /** Which website subscriptions of an account had their payment given back, and when. */
  async refunds(userId: string): Promise<Map<string, number>> {
    const { results } = await this.db.prepare("SELECT subscription, refunded_at AS at FROM web_subscriptions WHERE user_id = ? AND refunded_at IS NOT NULL").bind(userId).all<{ subscription: string; at: number }>();
    return new Map(results.map((r) => [r.subscription, r.at]));
  }

  /** The payment of a website subscription was given back at `at`. RevenueCat has to be told, from `ms` on. */
  async noteRefund(userId: string, subscription: string, at: number, ms: number): Promise<void> {
    await this.db.prepare(
      `INSERT INTO web_subscriptions (subscription, user_id, refunded_at, untold_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (subscription) DO UPDATE SET refunded_at = COALESCE(refunded_at, excluded.refunded_at), untold_at = excluded.untold_at`).bind(subscription, userId, at, ms).run();
  }

  /** Where the buyer lives. Nothing to note once the account is gone. */
  async keepCountry(userId: string, subscription: string, country: string): Promise<void> {
    await this.db.prepare(
      `INSERT INTO web_subscriptions (subscription, user_id, country) SELECT ?1, id, ?2 FROM users WHERE id = ?3
       ON CONFLICT (subscription) DO UPDATE SET country = excluded.country`).bind(subscription, country, userId).run();
  }

  /** Takes the turn at telling RevenueCat about a subscription, until `until`. False means that someone else is at it. In milliseconds. */
  async takePost(userId: string, subscription: string, until: number, at: number): Promise<boolean> {
    return (await this.db.prepare(
      `INSERT INTO web_subscriptions (subscription, user_id, posting_until) VALUES (?, ?, ?)
       ON CONFLICT (subscription) DO UPDATE SET posting_until = excluded.posting_until WHERE posting_until IS NULL OR posting_until <= ? RETURNING subscription`,
    ).bind(subscription, userId, until, at).first()) !== null;
  }

  async endPost(subscription: string, until: number): Promise<void> {
    await this.db.prepare("UPDATE web_subscriptions SET posting_until = NULL WHERE subscription = ? AND posting_until = ?").bind(subscription, until).run();
  }

  /** RevenueCat still has to be told. Nothing to note once the account is gone. */
  async markUntold(userId: string, subscription: string, at: number): Promise<void> {
    await this.db.prepare(
      `INSERT INTO web_subscriptions (subscription, user_id, untold_at) SELECT ?1, id, ?2 FROM users WHERE id = ?3
       ON CONFLICT (subscription) DO UPDATE SET untold_at = excluded.untold_at`).bind(subscription, at, userId).run();
  }

  /** RevenueCat was told at `at`, which covers whatever happened before that. */
  async clearUntold(subscription: string, at: number): Promise<void> {
    await this.db.prepare("UPDATE web_subscriptions SET untold_at = NULL WHERE subscription = ? AND untold_at <= ?").bind(subscription, at).run();
  }

  /** What RevenueCat still has to be told, of one account or of everybody, the longest waiting first. */
  async untold(limit: number, userId: string | null = null): Promise<{ userId: string; subscription: string }[]> {
    return (await this.db.prepare("SELECT user_id AS userId, subscription FROM web_subscriptions WHERE untold_at IS NOT NULL AND (?1 IS NULL OR user_id = ?1) ORDER BY untold_at LIMIT ?2")
      .bind(userId, limit).all<{ userId: string; subscription: string }>()).results;
  }

  async keepStripeCustomer(userId: string, customer: string): Promise<void> {
    await this.db.prepare("UPDATE users SET stripe_customer = ? WHERE id = ?").bind(customer, userId).run();
  }

  /**
   * Takes a turn at something, unless the last turn was under `seconds` ago. False means someone
   * else has it.
   */
  async takeTurn(userId: string, what: "checkout_at" | "refresh_at", seconds: number, now: number): Promise<boolean> {
    return (await this.db.prepare(`UPDATE users SET ${what} = ? WHERE id = ? AND (${what} IS NULL OR ${what} <= ?) RETURNING id`)
      .bind(now, userId, now - seconds).first()) !== null;
  }

  /** Ends the turn taken at `at`, and nobody else's. */
  async endTurn(userId: string, what: "checkout_at", at: number): Promise<void> {
    await this.db.prepare(`UPDATE users SET ${what} = NULL WHERE id = ? AND ${what} = ?`).bind(userId, at).run();
  }

  /** Notes a withdrawal and ends access, before Stripe is asked for anything. */
  async startWithdrawal(userId: string, at: number, all: Withdrawn[], readAt: number): Promise<void> {
    await this.db.batch([
      ...all.map((w) => this.db.prepare("INSERT OR IGNORE INTO withdrawals (subscription, user_id, at, invoice, amount, currency, too_late, email, refunded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(w.subscription, userId, at, w.invoice, w.amount, w.currency, w.tooLate, w.email, w.refundedAt)),
      this.db.prepare("UPDATE subscriptions SET expires_at = MIN(expires_at, ?), will_renew = 0, read_at = ? WHERE user_id = ? AND store = 'stripe'").bind(at, readAt, userId),
      // What was still to be said about it isn't true any more.
      this.db.prepare("DELETE FROM notices WHERE user_id = ? AND sent_at IS NULL AND kind <> 'withdrawn'").bind(userId),
    ]);
  }

  /** What an account withdrew from and Stripe may still renew. */
  async unended(userId: string): Promise<Withdrawn[]> {
    return (await this.db.prepare(`SELECT ${WITHDRAWN} FROM withdrawals WHERE user_id = ? AND ended_at IS NULL ORDER BY at`).bind(userId).all<Withdrawn>()).results;
  }

  /** Withdrawals of anyone's that aren't finished, the ones tried least first. After `maxTries` a refund is left to a person, and RevenueCat has long found out by itself. */
  async unfinished(limit: number, maxTries: number): Promise<Withdrawn[]> {
    const { results } = await this.db.prepare(
      `SELECT ${WITHDRAWN} FROM withdrawals WHERE ended_at IS NULL OR ((refunded_at IS NULL OR told_at IS NULL) AND tries < ?) ORDER BY tries, at LIMIT ?`).bind(maxTries, limit).all<Withdrawn>();
    return results;
  }

  async triedWithdrawal(subscription: string): Promise<void> {
    await this.db.prepare("UPDATE withdrawals SET tries = tries + 1 WHERE subscription = ?").bind(subscription).run();
  }

  async refunded(subscription: string, now: number): Promise<void> {
    await this.db.prepare("UPDATE withdrawals SET refunded_at = ? WHERE subscription = ?").bind(now, subscription).run();
  }

  async told(subscription: string, now: number): Promise<void> {
    await this.db.prepare("UPDATE withdrawals SET told_at = ? WHERE subscription = ?").bind(now, subscription).run();
  }

  /** The subscription is over. The email waits with its text. `later` was charged before it could be ended, and is owed too. */
  async endWithdrawal(w: Withdrawn, later: { invoice: string; amount: number; currency: string } | null, notice: { key: string; body: string }, now: number): Promise<void> {
    await this.db.batch([
      this.db.prepare("INSERT OR IGNORE INTO notices (key, user_id, kind, about_at, email, body, created_at) VALUES (?, ?, 'withdrawn', ?, ?, ?, ?)").bind(notice.key, w.userId, w.at, w.email, notice.body, now),
      ...(later ? [this.db.prepare("INSERT OR IGNORE INTO withdrawals (subscription, user_id, at, invoice, amount, currency, ended_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .bind(`${w.subscription} ${later.invoice}`, w.userId, w.at, later.invoice, later.amount, later.currency, now)] : []),
      this.db.prepare("UPDATE withdrawals SET ended_at = ?, email = NULL WHERE subscription = ?").bind(now, w.subscription),
    ]);
  }

  /** Finished ones of accounts that are gone. */
  async forgetWithdrawals(): Promise<void> {
    await this.db.prepare("DELETE FROM withdrawals WHERE ended_at IS NOT NULL AND refunded_at IS NOT NULL AND user_id NOT IN (SELECT id FROM users)").run();
  }

  /** When this account last withdrew. What it bought on the website before that is over. */
  async withdrawnAt(userId: string): Promise<number | null> {
    return this.db.prepare("SELECT MAX(at) AS at FROM withdrawals WHERE user_id = ?").bind(userId).first<number>("at");
  }

  /**
   * Notes a reminder for every website subscription on `product` whose next payment is under `days`
   * away, or `trialDays` when it is the first one. One a period, however often this runs.
   */
  async remind(product: string, days: number, trialDays: number, now: number): Promise<void> {
    await this.db.prepare(
      `INSERT OR IGNORE INTO notices (key, user_id, kind, about_at, created_at)
       SELECT 'renews:' || user_id || ':' || period_started_at, user_id, 'renews', expires_at, ?1 FROM subscriptions
       WHERE store = 'stripe' AND product_id = ?2 AND will_renew = 1 AND problem_since IS NULL
       AND expires_at > ?1 AND expires_at <= ?1 + CASE is_trial WHEN 1 THEN ?3 ELSE ?4 END * 86400`,
    ).bind(now, product, trialDays, days).run();
  }

  /** Emails still to send, the ones tried least first. */
  async waiting(limit: number): Promise<Waiting[]> {
    const { results } = await this.db.prepare(
      "SELECT key, user_id AS userId, kind, about_at AS aboutAt, ends_at AS endsAt, email, body, tries FROM notices WHERE sent_at IS NULL ORDER BY tries, created_at LIMIT ?",
    ).bind(limit).all<Waiting>();
    return results;
  }

  async waitingCount(): Promise<number> {
    return (await this.db.prepare("SELECT COUNT(*) AS n FROM notices WHERE sent_at IS NULL").first<number>("n")) ?? 0;
  }

  /** Sent, or not needed after all. Its address and text go. */
  async settled(key: string, now: number): Promise<void> {
    await this.db.prepare("UPDATE notices SET sent_at = ?, email = NULL, body = NULL WHERE key = ?").bind(now, key).run();
  }

  /** Not true now, but it may be again. */
  async dropNotice(key: string): Promise<void> {
    await this.db.prepare("DELETE FROM notices WHERE key = ?").bind(key).run();
  }

  async triedToSend(key: string): Promise<void> {
    await this.db.prepare("UPDATE notices SET tries = tries + 1 WHERE key = ?").bind(key).run();
  }

  /** Before an account goes. A withdrawal's email still has to be sent, with the address it already holds. */
  async forgetNotices(userId: string): Promise<void> {
    await this.db.prepare("DELETE FROM notices WHERE user_id = ? AND (sent_at IS NOT NULL OR email IS NULL)").bind(userId).run();
  }

  /** An address of the account's own, for when Stripe has none. */
  async email(userId: string): Promise<string | null> {
    return this.db.prepare("SELECT email FROM identities WHERE user_id = ? AND email IS NOT NULL ORDER BY created_at LIMIT 1").bind(userId).first<string>("email");
  }

  /** Accounts whose payment nobody has asked about since `before`, the longest ago first. */
  async unchecked(before: number, now: number, limit: number): Promise<string[]> {
    const { results } = await this.db.prepare(
      `SELECT user_id AS id FROM subscriptions
       WHERE checked_at < ?1 AND (expires_at > ?2 OR (will_renew = 1 AND expires_at > ?2 - ${60 * 86_400}))
       GROUP BY user_id ORDER BY MIN(checked_at) LIMIT ?3`,
    ).bind(before, now, limit).all<{ id: string }>();
    return results.map((r) => r.id);
  }

  /** Puts an account that couldn't be asked about behind the others. */
  async askLater(userId: string, checkedAt: number): Promise<void> {
    await this.db.prepare("UPDATE subscriptions SET checked_at = MAX(checked_at, ?) WHERE user_id = ?").bind(checkedAt, userId).run();
  }
}
