// Who may use the app, and what changes that. The answers of RevenueCat and Stripe are stored so that
// most requests don't have to ask, and asked for again when they may be out of date.
import type { AccountsConfig } from "../accounts/config.ts";
import { reason } from "../accounts/http.ts";
import type { Log } from "../axiom.ts";
import { type BillingConfig, isOurProduct, PRODUCTS, REMIND_DAYS, REMIND_TRIAL_DAYS, TRIAL_DAYS } from "./config.ts";
import { Included } from "./included.ts";
import { cancelledMail, chargedMail, type Mail, renewsMail, sendMail, withdrawnMail } from "./mail.ts";
import { canWithdraw } from "./places.ts";
import { asStripeSays } from "./paid.ts";
import { counts, deleteCustomer, postStripePurchase, type Purchase, purchasesOf, RevenueCatError, toSubscription } from "./revenuecat.ts";
import { BillingStore, type Notice, type Saved, type Store, type Subscription, type Waiting, type Withdrawn } from "./store.ts";
import { type Charge, isOpen, isOver, Stripe, type StripeSubscription } from "./stripe.ts";

const HOUR = 3_600;
const DAY = 86_400;
/**
 * How long a period that is set to renew stays open past its end while nobody has said whether it was
 * paid. It ends the moment a payment is known to have failed. It also covers RevenueCat or Stripe being down.
 */
const RENEWAL_SECONDS = DAY;
/** How often to ask again while a renewal is due. */
const RETRY_SECONDS = 300;
/** Stripe starts the next period first and charges for it about an hour later. */
const CHARGED_SECONDS = 2 * HOUR;

/** Older news than this comes from a record we are only now reading, and is not worth an email. */
const NEWS_SECONDS = 3 * DAY;
/** An email or a refund that has failed this often, once an hour, won't work any more. */
export const MAX_TRIES = 72;

/**
 * How many accounts Apple's test purchases can keep open in live at once. App Review and TestFlight need them, but they are free,
 * and until the app's first real sale RevenueCat even takes ones that anybody can make on a Mac.
 */
export const TEST_ACCOUNTS = 10;
/** How far Apple's clock may be ahead of ours. */
const CLOCK_SECONDS = 300;

/** How long opening a payment page can take before another try is let in. */
export const CHECKOUT_SECONDS = 60;

/** How long to wait before telling RevenueCat again when it is busy, in milliseconds. */
const BUSY_WAITS = [1_000, 3_000];
/** Telling RevenueCat takes no longer than this, or a second more, so that Stripe still waits for our answer. */
const POST_MS = 10_000;
/** A little more than one request to RevenueCat can take. */
const POST_TURN_MS = 10_000;
const TURN_WAIT_MS = 500;
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export interface Deps {
  fetch: typeof fetch;
  /** Milliseconds, to tell which of two answers is newer. */
  clock: () => number;
  /** Tests don't really wait. */
  wait?: (ms: number) => Promise<void>;
  log: Log;
}

export interface Access {
  /** Until when by what they have here, or null for someone who has none. */
  until: number | null;
  /** When access that comes with Vacation Price Tracker ends, to the second, or null without any. */
  bundledUntil: number | null;
  free: boolean;
  subscriptions: Saved[];
}

/** Until when a subscription opens the app, allowing for a renewal that is on its way. */
function openUntil(s: Subscription): number {
  return s.expiresAt + (s.willRenew && s.problemSince === null ? RENEWAL_SECONDS : 0);
}

/** Apple tries a failed renewal again for up to 60 days, and Stripe for two weeks. */
export const mayStillRenew = (s: Subscription, now: number) => s.willRenew && s.expiresAt > now - 60 * DAY;

function outOfDate(s: Saved, now: number): boolean {
  const age = now - s.checkedAt;
  // Looked at before the charge, so whether that went through isn't known.
  const charged = s.periodStartedAt + CHARGED_SECONDS;
  if (s.store === "stripe" && !s.isTrial && s.checkedAt < charged && now >= charged && s.expiresAt > now) return true;
  if (age > DAY) return s.expiresAt > now || mayStillRenew(s, now);
  return s.willRenew && s.expiresAt <= now && age > RETRY_SECONDS && now - s.expiresAt < 2 * DAY;
}

/**
 * The emails that a website purchase calls for now: that it was cancelled, and that a payment can
 * still be taken back. `before` is what was stored: a payment can succeed two weeks late. Who is in the EU or UK is looked up when they are sent.
 */
function noticesFor(userId: string, s: Subscription, before: Subscription[], now: number): Notice[] {
  if (s.store !== "stripe") return [];
  const recent = (at: number) => at > now - NEWS_SECONDS;
  const notices: Notice[] = [];
  const endsAt = s.expiresAt;
  if (s.cancelledAt && recent(s.cancelledAt) && !s.refundedAt && s.problemSince === null && endsAt > now) {
    notices.push({ key: `cancelled:${userId}:${s.cancelledAt}`, kind: "cancelled", aboutAt: s.cancelledAt, endsAt });
  }
  const first = before.some((was) => was.isTrial) || !s.startedAt || s.periodStartedAt - s.startedAt < (TRIAL_DAYS + 1) * DAY;
  if (!s.isTrial && s.problemSince === null && !s.refundedAt && (recent(s.periodStartedAt) || before.some((was) => was.problemSince !== null)) && (first || s.productId === PRODUCTS.yearly)) {
    notices.push({ key: `charged:${userId}:${s.periodStartedAt}`, kind: "charged", aboutAt: s.periodStartedAt, endsAt: null });
  }
  return notices;
}

/** Whether it was bought before the account last withdrew. */
const withdrew = (s: Subscription, withdrawnAt: number | null) => s.store === "stripe" && withdrawnAt !== null && (s.startedAt ?? s.periodStartedAt) <= withdrawnAt;

interface Money { amount: number; currency: string }
type Part = Pick<Withdrawn, "subscription" | "invoice" | "amount" | "currency" | "tooLate">;

/** What someone can withdraw from now, and what they get back. */
export interface Withdrawable {
  /** Until when, in Unix seconds. */
  until: number;
  parts: Part[];
  refund: Money | null;
  email: string | null;
}

const moneyOf = (w: Part): Money | null => (w.amount && w.currency ? { amount: w.amount, currency: w.currency } : null);
/** Stripe keeps a customer to one currency. */
const total = (parts: Part[]): Money | null => {
  const back = parts.flatMap((p) => moneyOf(p) ?? []);
  return back.length ? { amount: back.reduce((sum, m) => sum + m.amount, 0), currency: back[0]!.currency } : null;
};

export class Billing {
  readonly store: BillingStore;
  readonly stripe: Stripe | null;
  private readonly included: Included | null;

  constructor(private readonly accounts: AccountsConfig, readonly config: BillingConfig, private readonly deps: Deps) {
    this.store = new BillingStore(accounts.db, accounts.secret, accounts.mode);
    this.stripe = config.stripe && new Stripe(config.stripe, deps.fetch);
    this.included = config.included && new Included(accounts.db, config.included, (userId) => this.store.verifiedEmails(userId), deps);
  }

  /** Marked in the database, or on the list of people who never pay. */
  async isFree(userId: string): Promise<boolean> {
    return (await this.store.isFree(userId)) || (await this.store.verifiedEmails(userId)).some(this.accounts.paysNothing);
  }

  /** Whether the statistics leave this account out: it never pays, or was invited before the opening. It decides nothing else. */
  async isTester(userId: string): Promise<boolean> {
    return (await this.isFree(userId)) || (await this.store.emails(userId)).some(this.accounts.invited);
  }

  /** With `all`, what comes with Vacation Price Tracker is asked about for someone with their own access too, to show both. */
  async access(userId: string, now: number, all = false): Promise<Access> {
    if (await this.isFree(userId)) return { until: Number.MAX_SAFE_INTEGER, bundledUntil: null, free: true, subscriptions: await this.store.subscriptions(userId) };
    let subscriptions = await this.store.subscriptions(userId);
    if (subscriptions.some((s) => outOfDate(s, now))) {
      try {
        await this.refresh(userId, now);
        subscriptions = await this.store.subscriptions(userId);
      } catch (err) {
        this.deps.log(JSON.stringify({ event: "subscription_check_failed", error: reason(err) }));
      }
    }
    subscriptions = await this.withinTestLimit(userId, subscriptions, now);
    const end = Math.max(0, ...subscriptions.map((s) => openUntil(s)));
    const until = end > now ? end : null;
    return { until, bundledUntil: await this.bundled(userId, now, all || until === null), free: false, subscriptions };
  }

  /** Never throws: what someone has here doesn't depend on it. Without `ask` nobody waits for the other server. */
  private async bundled(userId: string, now: number, ask: boolean): Promise<number | null> {
    try {
      return (await this.included?.until(userId, now, ask)) ?? null;
    } catch (err) {
      this.deps.log(JSON.stringify({ event: "included_check_failed", error: reason(err) }));
      return null;
    }
  }

  /**
   * For someone without access: whether they paid on the website and it just hasn't opened anything yet. They must not be
   * sold another. Where only the news got lost, it opens now. Without `ask` it asks Stripe nothing, and is null when only
   * Stripe could tell. It throws when Stripe can't say.
   */
  async waiting(userId: string, now: number, ask: boolean): Promise<boolean | null> {
    const customer = this.stripe && await this.store.stripeCustomer(userId);
    if (!this.stripe || !customer) return false;
    if (!ask) return null;
    const refunded = await this.store.refunds(userId);
    const withdrawnAt = await this.store.withdrawnAt(userId) ?? 0;
    const counting = (await this.stripe.history(customer)).filter((s) => !isOver(s) && !refunded.has(s.id) && s.created > withdrawnAt);
    const paid = counting.find(isOpen);
    if (paid) {
      try {
        await this.follow(userId, paid.id, now);
      } catch (err) {
        this.deps.log(JSON.stringify({ event: "subscription_check_failed", error: reason(err) }));
      }
      return (await this.access(userId, now)).until === null;
    }
    for (const s of counting) if (s.status === "incomplete" && await this.stripe.onItsWay(s.id)) return true;
    return false;
  }

  /** Has the next look at someone's access ask Vacation Price Tracker again. */
  async askIncludedSoon(userId: string): Promise<void> {
    await this.included?.askSoon(userId);
  }

  /** The hourly run's part: one account after another, while `room` says that there is some. */
  async checkIncluded(now: number, limit: number, room: () => boolean): Promise<void> {
    if (this.included) for (const userId of await this.included.due(now, limit)) if (room()) await this.included.until(userId, now, true);
  }

  /**
   * In live, leaves out a test purchase that opens nothing: one that has ended, or when TEST_ACCOUNTS others were bought
   * or renewed later. The newest stay, so a reviewer gets in when they buy. Someone left out sees no subscription and
   * can buy a real one, which is never counted.
   */
  private async withinTestLimit(userId: string, subscriptions: Saved[], now: number): Promise<Saved[]> {
    const test = subscriptions.find((s) => s.sandbox);
    if (this.accounts.mode !== "live" || !test) return subscriptions;
    const real = subscriptions.filter((s) => !s.sandbox);
    // A made-up one that starts later than now would outrank everyone.
    if (openUntil(test) <= now || test.periodStartedAt > now + CLOCK_SECONDS) return real;
    if (real.some((s) => openUntil(s) > now)) return subscriptions;
    if ((await this.store.newerTests(userId, test.periodStartedAt, now, now + CLOCK_SECONDS, RENEWAL_SECONDS)) < TEST_ACCOUNTS) return subscriptions;
    this.deps.log(JSON.stringify({ event: "test_purchases_full" }));
    return real;
  }

  /**
   * Asks RevenueCat, and Stripe about what was bought here, and stores the answer. Doing it twice
   * changes nothing. A purchase missing from RevenueCat's answer hasn't ended: an App Store one stays
   * until its own end, unless `movedAway` says that those have gone to another account, and Stripe
   * knows about the others. Returns every purchase of ours that RevenueCat listed, as it did.
   */
  async refresh(userId: string, now: number, movedAway = false): Promise<Subscription[]> {
    const { revenueCat } = this.config;
    if (!revenueCat) throw new Error("RevenueCat is not set up");
    const stored = await this.store.subscriptions(userId);
    const readAt = this.deps.clock();
    let purchases: [string, Purchase & { store: Store }][];
    try {
      purchases = Object.entries(await purchasesOf(revenueCat, userId, this.deps.fetch)).filter((e): e is [string, Purchase & { store: Store }] => counts(e[1], this.accounts.mode));
    } catch (err) {
      await this.withoutRevenueCat(userId, stored, now, readAt);
      throw err;
    }
    let stripeIds = new Map<string, string>();
    let history: StripeSubscription[] = [];
    const listsStripe = purchases.some(([, p]) => p.store === "stripe");
    if (listsStripe || stored.some((s) => s.store === "stripe")) {
      if (!this.stripe) throw new Error("There is a Stripe purchase, and Stripe is not set up");
      if (listsStripe) stripeIds = await this.stripe.catalog();
      history = await this.historyOf(userId);
    }
    // Stripe's news of a refund got lost, perhaps. It says how much was given back.
    const refunds = purchases.some(([, p]) => p.store === "stripe" && p.refunded_at) ? await this.noteRefunds(userId, history, now) : false;

    const withdrawnAt = await this.store.withdrawnAt(userId);
    const over = (s: Subscription) => withdrew(s, withdrawnAt);
    const settle = (s: Subscription, was: Subscription | undefined) => (s.store === "stripe" ? this.settleStripe(s, was, history, withdrawnAt, now) : s);
    const best = new Map<string, Subscription>();
    const slot = (s: Subscription) => `${s.store} ${s.sandbox}`;
    // Monthly and yearly in one store: the one that lasts longer counts.
    const consider = (s: Subscription) => {
      const other = best.get(slot(s));
      if (!other || s.expiresAt > other.expiresAt) best.set(slot(s), s);
    };
    const listed = new Set<Saved>();
    const answer: Subscription[] = [];
    for (const [id, p] of purchases) {
      const product = p.store === "stripe" ? stripeIds.get(id) : id;
      if (!product || !isOurProduct(product)) {
        // Someone may have paid for this and got nothing, so it has to be seen.
        this.deps.log(JSON.stringify({ event: "unknown_product", store: p.store, id }));
        continue;
      }
      const was = stored.find((s) => s.productId === product && s.store === p.store && s.sandbox === (p.is_sandbox === true));
      // A trial on another plan still says when the free days ended, if the news of the switch was missed.
      const trial = stored.find((s) => s.isTrial && s.store === p.store && s.sandbox === (p.is_sandbox === true));
      const s = toSubscription(product, p, was ?? trial);
      if (!s) continue;
      if (was) listed.add(was);
      consider(settle(s, was ?? trial));
      answer.push(s);
    }
    const unlisted = stored.filter((s) => !listed.has(s));
    const moved = unlisted.filter((s) => movedAway && s.store === "app_store");
    const missing = unlisted.filter((s) => s.store === "app_store" && !moved.includes(s));
    for (const s of unlisted) if (s.store === "stripe") consider(settle(s, s));
    // One that is missing and lasts longer than what was found in its store keeps its place.
    for (const s of missing) consider(s);
    const kept = new Set<Subscription>(missing.filter((s) => best.get(slot(s)) === s));
    const found = [...best.values()].filter((s) => !kept.has(s));
    const notices = found.flatMap((s) => (over(s) || !this.config.europe ? [] : noticesFor(userId, s, stored.filter((was) => was.store === s.store), now)));
    await this.store.save(userId, { found, missing: [...kept], moved, notices }, now, readAt);
    // The hourly run does it otherwise.
    if (refunds) await this.saveRefunded(userId, now).then(() => this.tellUntold(userId)).catch((err: unknown) => this.deps.log(JSON.stringify({ event: "refund_untold", error: reason(err) })));
    return answer;
  }

  private async historyOf(userId: string): Promise<StripeSubscription[]> {
    const customer = await this.store.stripeCustomer(userId);
    if (!customer) return [];
    const history = await this.stripe!.history(customer);
    const refunds = await this.store.refunds(userId);
    return history.map((s) => ({ ...s, refundedAt: refunds.get(s.id) ?? null }));
  }

  /** Looks which running ones had their payment given back since, and writes that down for good. True when there are any. */
  private async noteRefunds(userId: string, history: StripeSubscription[], now: number): Promise<boolean> {
    let found = false;
    for (const s of history) {
      if (isOver(s) || s.refundedAt !== null || !(await this.stripe!.givenBack(s))) continue;
      await this.store.noteRefund(userId, s.id, now, this.deps.clock());
      s.refundedAt = now;
      found = true;
    }
    return found;
  }

  /** A website purchase as it really stands. */
  private settleStripe(s: Subscription, was: Subscription | undefined, history: StripeSubscription[], withdrawnAt: number | null, now: number): Subscription {
    const real = asStripeSays(s, was, history, now);
    if (!real) {
      // Someone who paid may be shut out by this, so it has to be seen.
      if (s.expiresAt > now && !withdrew(s, withdrawnAt)) this.deps.log(JSON.stringify({ event: "unknown_to_stripe" }));
      return { ...s, expiresAt: Math.min(s.expiresAt, now), willRenew: false, problemSince: null, cancelledAt: null };
    }
    // Stripe can be slow to end what was withdrawn from, and access doesn't come back meanwhile.
    return withdrew(real, withdrawnAt) ? { ...real, expiresAt: Math.min(real.expiresAt, withdrawnAt!), willRenew: false, cancelledAt: null } : real;
  }

  /** RevenueCat doesn't answer. What was bought here is still right by Stripe alone. */
  private async withoutRevenueCat(userId: string, stored: Saved[], now: number, readAt: number): Promise<void> {
    const mine = stored.filter((s) => s.store === "stripe");
    // It still has to be asked.
    if (mine.length && this.stripe) await this.saveStripe(userId, await this.historyOf(userId), stored, now, readAt, Math.min(...mine.map((s) => s.checkedAt)));
  }

  /** Saves what was bought here as Stripe has it, a first purchase too. */
  private async saveStripe(userId: string, history: StripeSubscription[], stored: Saved[], now: number, readAt: number, checkedAt = now): Promise<void> {
    const withdrawnAt = await this.store.withdrawnAt(userId);
    const mine = stored.filter((s) => s.store === "stripe");
    let found = mine.map((s) => this.settleStripe(s, s, history, withdrawnAt, now));
    if (!mine.length) {
      const newest = [...history].sort((a, b) => b.created - a.created).find((s) => s.product !== null && isOurProduct(s.product));
      if (!newest) return;
      const first: Subscription = {
        store: "stripe", sandbox: this.accounts.mode === "test", productId: newest.product!, isTrial: false,
        periodStartedAt: newest.startedAt, expiresAt: newest.endsAt, problemSince: null, willRenew: false,
      };
      // None that ever got as far as being paid for.
      if (!asStripeSays(first, undefined, history, now)) return;
      found = [this.settleStripe(first, undefined, history, withdrawnAt, now)];
    }
    const notices = found.flatMap((s) => (withdrew(s, withdrawnAt) || !this.config.europe ? [] : noticesFor(userId, s, mine, now)));
    await this.store.save(userId, { found, missing: [], moved: [], notices }, now, readAt, checkedAt);
  }

  /** After a refund was written down: reads it all again from then on, so that whoever read before it can't overwrite this. */
  private async saveRefunded(userId: string, now: number): Promise<void> {
    const readAt = this.deps.clock();
    await this.saveStripe(userId, await this.historyOf(userId), await this.store.subscriptions(userId), now, readAt);
  }

  /**
   * After something happened to a website subscription: it was bought, renewed, failed or ended. The
   * return page and Stripe's webhook both call it, in either order. Stripe's word is saved first and
   * decides here. Then this throws until RevenueCat has it too, so that Stripe sends it again.
   */
  async follow(userId: string, subscription: string, now: number): Promise<void> {
    if (!this.stripe || !this.config.stripe) return;
    const bought = await this.stripe.running(subscription);
    // The account was deleted while the payment page was open. Nobody could use what it bought, or cancel it.
    if (!(await this.store.exists(userId))) return bought ? this.undo(userId, subscription) : undefined;
    // The first payment is still on its way.
    if (bought?.status === "incomplete") return;
    try {
      await this.followOn(userId, subscription, bought, now);
    } catch (err) {
      // Nothing can be saved for an account that went a moment ago.
      if (await this.store.exists(userId)) throw err;
    }
    if (bought && !(await this.store.exists(userId))) await this.undo(userId, subscription);
  }

  private async followOn(userId: string, subscription: string, bought: StripeSubscription | null, now: number): Promise<void> {
    const stored = await this.store.subscriptions(userId);
    const readAt = this.deps.clock();
    const history = await this.historyOf(userId);
    await this.saveStripe(userId, history, stored, now, readAt);
    // RevenueCat hears of an ended one within two hours by itself, and of one that is posted at once.
    if (!bought || history.some((s) => s.id === subscription && s.refundedAt !== null)) return this.tellOf(userId, subscription);
    // RevenueCat refuses one whose payment failed.
    if (!isOpen(bought)) return;
    const customer = await this.store.stripeCustomer(userId);
    if (customer) {
      // Another payment page left open could be paid too. First, as what follows can fail.
      await this.stripe!.expireOpenSessions(customer);
      const paying = (await this.stripe!.subscriptions(customer)).length;
      if (paying > 1) this.deps.log(JSON.stringify({ event: "duplicate_subscription", subscriptions: paying }));
    }
    await this.post(userId, bought.id);
    const listed = await this.refresh(userId, now);
    // An earlier purchase of the same plan has the same name, so the dates have to fit too.
    if (!listed.some((s) => s.store === "stripe" && (!bought.product || s.productId === bought.product) && s.periodStartedAt >= bought.created - HOUR)) {
      throw new Error("RevenueCat doesn't list a paid checkout yet");
    }
  }

  /**
   * After money went back to one of Stripe's customers, whoever did it. All of the current period's
   * payment ends access at once. Not knowing the customer is fine: other apps share the account.
   */
  async refundedTo(customer: string, now: number): Promise<void> {
    const userId = await this.store.holderOf(customer);
    if (!userId || !this.stripe) return;
    const running = (await this.historyOf(userId)).filter((s) => !isOver(s));
    // Written down when it was tried before, too.
    if (await this.noteRefunds(userId, running, now) || running.some((s) => s.refundedAt !== null)) {
      await this.saveRefunded(userId, now);
    // Part of a payment, or an older one. We only ever give back all of it, so somebody has
    // to look: it is in Stripe's dashboard, at the time of this line.
    } else if (running.length) this.deps.log(JSON.stringify({ event: "refund_left_alone" }));
    await this.tellUntold(userId);
  }

  /** Tells RevenueCat all that it hasn't heard yet about one account. */
  private async tellUntold(userId: string): Promise<void> {
    for (const { subscription } of await this.store.untold(10, userId)) await this.tellOf(userId, subscription);
  }

  /** Tells RevenueCat about one subscription, and first ends one whose payment was given back, or Stripe would charge again. */
  async tellOf(userId: string, subscription: string): Promise<void> {
    if ((await this.store.refunds(userId)).has(subscription)) {
      try {
        await this.stripe!.cancel(subscription);
      } catch (err) {
        // Behind the others that wait, or it could keep them waiting for good.
        await this.store.markUntold(userId, subscription, this.deps.clock());
        throw err;
      }
    }
    try {
      await this.post(userId, subscription);
    } catch (err) {
      if (!(err instanceof RevenueCatError && err.final)) throw err;
      this.deps.log(JSON.stringify({ event: "purchase_refused", error: reason(err) }));
    } finally {
      // Posting made RevenueCat a customer again if the account went a moment ago.
      if (!(await this.store.exists(userId))) await deleteCustomer(this.config.revenueCat!, userId, this.deps.fetch);
    }
  }

  /**
   * Has RevenueCat read a subscription. It takes one request at a time about a purchase and refuses the
   * others, so ours take turns, and wait a little when somebody else's is in the way. When it still
   * can't be told, that is noted for the hourly run, unless `note` is false, and this throws.
   */
  private async post(userId: string, subscription: string, note = true): Promise<void> {
    const { clock, wait = sleep } = this.deps;
    const end = clock() + POST_MS;
    const waits = [...BUSY_WAITS];
    try {
      for (;;) {
        const at = clock();
        const turn = at + POST_TURN_MS;
        if (!(await this.store.takePost(userId, subscription, turn, at))) {
          if (at + TURN_WAIT_MS > end) throw new Error("another request to RevenueCat takes too long");
          await wait(TURN_WAIT_MS);
          continue;
        }
        let pause: number;
        try {
          await postStripePurchase(this.config.stripe!, userId, subscription, this.deps.fetch, Math.max(end - at, 1_000));
          await this.store.clearUntold(subscription, at);
          return;
        } catch (err) {
          if (!(err instanceof RevenueCatError && err.busy) || !waits.length) throw err;
          pause = Math.max(waits.shift()!, err.retryAfter * 1_000);
          if (clock() + pause > end) throw err;
        } finally {
          await this.store.endPost(subscription, turn);
        }
        await wait(pause);
      }
    } catch (err) {
      if (err instanceof RevenueCatError && err.final) await this.store.clearUntold(subscription, clock());
      else if (note) await this.store.markUntold(userId, subscription, clock());
      throw err;
    }
  }

  /**
   * What an account can withdraw from now, if it paid here and lives in the EU or UK. Withdrawing ends
   * every subscription it has here, as nobody could use or stop another one afterwards.
   */
  async withdrawable(userId: string, now: number): Promise<Withdrawable | null> {
    const customer = await this.store.stripeCustomer(userId);
    if (!this.config.europe || !customer || !this.stripe || (await this.store.unended(userId)).length) return null;
    const contracts = await this.stripe.contracts(customer);
    const until = Math.max(0, ...contracts.map((c) => c.until));
    if (until <= now) return null;
    const { email, country } = await this.stripe.contact(customer);
    if (!canWithdraw(country, contracts[0]!.currency)) return null;
    const parts: Withdrawable["parts"] = [];
    for (const c of contracts) {
      const inTime = c.until > now;
      const charge = inTime ? c.charge : null;
      // Some or all of it may have been given back already, by Link's support for one.
      const left = charge ? (await this.stripe.payments(charge.invoice)).reduce((sum, p) => sum + p.left, 0) : 0;
      parts.push({ subscription: c.subscription, invoice: charge && left ? charge.invoice : null, amount: left || null, currency: c.currency, tooLate: Number(!inTime && c.charge !== null) });
    }
    return { until, parts, refund: total(parts), email: email ?? await this.store.email(userId) };
  }

  /**
   * Ends the contract now and gives the last payment back. It counts from the moment it is written
   * down. When Stripe can't do its part, the hourly run does it.
   */
  async withdraw(userId: string, now: number): Promise<{ at: number; refund: Money | null; emailed: boolean } | null> {
    let all = await this.store.unended(userId);
    if (!all.length) {
      const found = await this.withdrawable(userId, now);
      if (!found) return null;
      all = found.parts.map((p) => ({ ...p, userId, at: now, email: found.email, tries: 0, endedAt: null, refundedAt: p.invoice ? null : now, toldAt: null }));
      await this.store.startWithdrawal(userId, now, all, this.deps.clock());
    }
    let emailed = true;
    for (const w of all) {
      try {
        emailed = await this.finish(w, now) && emailed;
      } catch (err) {
        emailed = false;
        this.deps.log(JSON.stringify({ event: "withdrawal_failed", error: reason(err) }));
      }
    }
    return { at: all[0]!.at, refund: total(all), emailed };
  }

  /** Ends what was withdrawn from, before anything that it would get in the way of. */
  async finishUnended(userId: string, now: number): Promise<void> {
    for (const w of await this.store.unended(userId)) await this.finish(w, now);
  }

  /**
   * Does what is left of one withdrawal. The refund comes first, and one that fails is tried again by
   * the hourly run, but it never keeps the subscription going. Throws when that can't be ended.
   * True when the email is sent too, which can also happen later.
   */
  async finish(w: Withdrawn, now: number): Promise<boolean> {
    if (!this.stripe) throw new Error("Stripe is not set up");
    let refunded = w.refundedAt !== null;
    if (!refunded) {
      try {
        await this.stripe.refund(w.invoice!, w.tries);
        await this.store.refunded(w.subscription, now);
        refunded = true;
      } catch (err) {
        await this.store.triedWithdrawal(w.subscription);
        // The row keeps the invoice for whoever does it by hand.
        this.deps.log(JSON.stringify({ event: w.tries + 1 >= MAX_TRIES ? "refund_abandoned" : "refund_failed", error: reason(err) }));
      }
    }
    if (w.endedAt !== null) {
      if (refunded && w.toldAt === null) await this.tell(w, true, now);
      return true;
    }
    let charge: Charge | undefined;
    try {
      await this.stripe.cancel(w.subscription);
      // When this comes late, Stripe may have charged them in between.
      if (now > w.at) charge = (await this.stripe.charges(w.subscription))[0];
    } catch (err) {
      // Counted once a run, so that others get their turn.
      if (refunded) await this.store.triedWithdrawal(w.subscription);
      throw err;
    }
    const later = charge && charge.paidAt > w.at && charge.invoice !== w.invoice ? charge : null;
    const back = total(later ? [w, { ...w, ...later }] : [w]);
    const notice = { key: `withdrawn:${w.subscription}`, body: withdrawnMail(w.at, back, refunded && !later, w.tooLate === 1).text };
    await this.store.endWithdrawal(w, later, notice, now);
    await this.tell(w, refunded, now);
    return this.send({ ...notice, userId: w.userId, kind: "withdrawn", aboutAt: w.at, endsAt: null, email: w.email, tries: 0 }, now);
  }

  /**
   * Has RevenueCat read a subscription again, which it does when it is posted. Otherwise it can take two
   * hours to notice, and the iPhone app stays open. `all` is whether the refund is done too: if not,
   * it is told again after that. Never throws, and the hourly run tries again.
   */
  private async tell(w: Withdrawn, all: boolean, now: number): Promise<void> {
    try {
      // Posting or asking makes a customer, and RevenueCat has to stay without one for a deleted account.
      if (!(await this.store.exists(w.userId))) return;
      // A payment made after the withdrawal is written down with its invoice behind the subscription.
      await this.post(w.userId, w.subscription.split(" ")[0]!, false);
      if (!(await this.store.exists(w.userId))) return await deleteCustomer(this.config.revenueCat!, w.userId, this.deps.fetch);
      if (all) await this.store.told(w.subscription, now);
    } catch (err) {
      if (all) await this.store.triedWithdrawal(w.subscription);
      this.deps.log(JSON.stringify({ event: "withdrawal_untold", error: reason(err) }));
      return;
    }
    try {
      await this.refresh(w.userId, now);
    } catch (err) {
      this.deps.log(JSON.stringify({ event: "subscription_check_failed", error: reason(err) }));
    }
  }

  /** Notes the reminders that are due before a yearly payment. */
  async remind(now: number): Promise<void> {
    if (this.config.europe) await this.store.remind(PRODUCTS.yearly, REMIND_DAYS, REMIND_TRIAL_DAYS, now);
  }

  /** Sends one email, or finds that nobody needs it. False means it is tried again later. */
  async send(n: Waiting, now: number): Promise<boolean> {
    if (!this.config.mail) return false;
    try {
      const mail = await this.mailFor(n, now);
      if (mail === "later") {
        await this.store.triedToSend(n.key);
        return false;
      }
      if (mail === "drop") {
        await this.store.dropNotice(n.key);
        return true;
      }
      if (mail) {
        if (!mail.to) throw new Error("no address to send to");
        await sendMail(this.config.mail, mail.to, mail, n.key, this.deps.fetch);
      }
      return await this.settle(n.key, now);
    } catch (err) {
      // A reminder is worth sending until the payment.
      const last = n.kind === "renews" ? now >= n.aboutAt : n.tries + 1 >= MAX_TRIES;
      await (last ? this.store.settled(n.key, now) : this.store.triedToSend(n.key));
      this.deps.log(JSON.stringify({ event: last ? "email_abandoned" : "email_failed", kind: n.kind, error: reason(err) }));
      return false;
    }
  }

  /** Null when there is nothing to say after all: they live elsewhere, or it isn't true any more. "drop" when it may be true again. */
  private async mailFor(n: Waiting, now: number): Promise<(Mail & { to: string | null }) | "later" | "drop" | null> {
    if (n.kind === "withdrawn") return { ...withdrawnMail(n.aboutAt, null, true, false), text: n.body ?? "", to: n.email };
    const customer = await this.store.stripeCustomer(n.userId);
    if (!customer || !this.stripe) return null;
    const { country, email } = await this.stripe.contact(customer);
    const to = email ?? await this.store.email(n.userId);
    if (n.kind === "cancelled") {
      // They may have changed their mind, or withdrawn, since.
      const currency = await this.stripe.ending(customer);
      return currency && canWithdraw(country, currency) ? { ...cancelledMail(n.aboutAt, n.endsAt!), to } : null;
    }
    if (n.kind === "renews") {
      const next = await this.stripe.renewal(customer);
      // Cancelled, and RevenueCat hasn't heard. They can still change their mind.
      if (!next) return "drop";
      if (!canWithdraw(country, next.currency)) return null;
      // Too late: that payment is over, and this is the one a year on.
      return next.at > now + (REMIND_DAYS + 1) * DAY ? null : { ...renewsMail(next), to };
    }
    const contracts = await this.stripe.contracts(customer);
    if (!canWithdraw(country, contracts[0]?.currency ?? "")) return null;
    const found = contracts.find((c) => c.until > now && c.charge);
    if (found?.charge) return { ...chargedMail(found.charge.paidAt, found.until - DAY), to };
    // Stripe starts a period before it takes the money. If that fails, this is noted again once it is paid.
    return now - n.aboutAt < 2 * DAY ? "later" : "drop";
  }

  private async settle(key: string, now: number): Promise<true> {
    await this.store.settled(key, now);
    return true;
  }

  /** Ends a purchase whose account is gone, and the customer that posting it may have made again. */
  private async undo(userId: string, subscription: string): Promise<void> {
    await this.stripe!.cancel(subscription);
    await deleteCustomer(this.config.revenueCat!, userId, this.deps.fetch);
  }

  /** Before an account is deleted. Anything that fails throws, and the account stays to try again. */
  async close(userId: string, now: number): Promise<void> {
    // Held until the account is gone, so that no new payment page appears.
    if (!(await this.store.takeTurn(userId, "checkout_at", CHECKOUT_SECONDS, now))) throw new Error("a payment page is opening");
    try {
      await this.endPayments(userId, now);
    } catch (err) {
      await this.store.endTurn(userId, "checkout_at", now);
      throw err;
    }
  }

  /**
   * After an account is deleted. Ending its subscription made Stripe send news, and following that up
   * before the account was gone made RevenueCat a customer again. Never throws: there is nothing to try again with.
   */
  async forget(userId: string): Promise<void> {
    if (!this.config.revenueCat) return;
    try {
      await deleteCustomer(this.config.revenueCat, userId, this.deps.fetch);
    } catch (err) {
      this.deps.log(JSON.stringify({ event: "customer_left_behind", error: reason(err) }));
    }
  }

  private async endPayments(userId: string, now: number): Promise<void> {
    // What was withdrawn from ends as a withdrawal, with its refund and email.
    await this.finishUnended(userId, now);
    const customer = await this.store.stripeCustomer(userId);
    if (customer) {
      if (!this.stripe) throw new Error("Stripe is not set up");
      if (await this.stripe.customerExists(customer)) {
        await this.stripe.expireOpenSessions(customer);
        for (const s of await this.stripe.subscriptions(customer)) await this.stripe.cancel(s.id);
      }
    }
    if (this.config.revenueCat) await deleteCustomer(this.config.revenueCat, userId, this.deps.fetch);
    await this.store.spreadTrial(userId, now);
    await this.store.forgetNotices(userId);
  }
}
