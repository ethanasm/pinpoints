// Whether the app opens, from what Apple (through RevenueCat) and our server last said. Kept on the
// phone, so that a subscriber with no connection still gets in.
import type { Plan, Provider, Subscription } from "../../../web/src/account/words.ts";

export interface Identity { provider: Provider; email: string | null }

/** Apple purchases, whether or not anyone is signed in. */
export interface AppleAnswer { at: number; subscriptions: Subscription[] }

/** The account someone is signed in to. The server decides about everything it lists. */
export interface AccountAnswer extends AppleAnswer {
  id: string;
  identities: Identity[];
  access: boolean;
  free: boolean;
  /** When access that comes with Vacation Price Tracker ends. Missing or null without any, and 0 when what came wasn't a time. Our server sends it only while INCLUDED_PRO is on. */
  bundledUntil?: number | null;
}

export interface Memory {
  apple: AppleAnswer | null;
  account: AccountAnswer | null;
  /**
   * Whose name RevenueCat records purchases under. It outlives a session that ran out, or a paying
   * subscriber who hadn't opened the app for a month would be shut out. Only signing out ends it.
   */
  customer?: string | null;
  /** A purchase made before signing in still has to be moved to the account. */
  moving?: boolean;
  /** Website subscriptions whose payment failed, kept when a session runs out, so that nobody pays twice. */
  unpaid?: Subscription[];
  /** Ordered from Apple and not confirmed: a parent or the bank may still have to approve it. Nothing more is ordered until that is settled, also after the app was closed. */
  ordered?: { plan: Plan; at: number; /** They signed out since. The Apple Account on the phone is the same, so it still counts, but nobody is thanked for it. */ left?: boolean } | undefined;
}

export const NOTHING: Memory = { apple: null, account: null };

const DAY = 86_400;
/** A renewal can be reported late, or the phone has no connection to hear of it. The server allows the same. */
const LATE = DAY;
/** How long a store goes on trying to take a payment that failed. Stripe tries for two weeks, and its last try can come late. */
const RETRIES: Record<Subscription["store"], number> = { app_store: 60 * DAY, stripe: 21 * DAY };

/** Until when a subscription opens the app. A payment that failed ends it with the days already paid for: there is no grace period. */
export const openUntil = (s: Subscription) => s.expiresAt + (s.willRenew && !s.paymentProblem ? LATE : 0);

/** When bundled access ends, in whole seconds since 1970, or 0 for anything else, such as text or milliseconds. */
export const endOf = (until: unknown) => (Number.isSafeInteger(until) && (until as number) > 0 && (until as number) < 1e11 ? (until as number) : 0);

export const appleOpen = (memory: Memory, now: number) => !!memory.apple?.subscriptions.some((s) => openUntil(s) > now);

/** Whether what was ordered from Apple has come through, even if it is over again by now. Nothing is ordered while an earlier one runs. */
export const delivered = (memory: Memory, now: number) => appleOpen(memory, now) || !!memory.apple?.subscriptions.some((s) => s.expiresAt > (memory.ordered?.at ?? Infinity));

export function accountOpen({ account }: Memory, now: number): boolean {
  if (!account?.access) return false;
  const { free, at, subscriptions } = account;
  if (free || subscriptions.some((s) => openUntil(s) > now)) return true;
  // To the second: VPT has already added what it allows for a late renewal.
  // One that makes no sense opens nothing: it must not fall back to the day below.
  if (account.bundledUntil !== undefined && account.bundledUntil !== null) return endOf(account.bundledUntil) > now;
  // What the server said holds for a day, whatever its reasons were, but not past a failed payment.
  return at + LATE > now && !subscriptions.some((s) => s.paymentProblem);
}

/** Until when access that comes with Vacation Price Tracker lasts, or null without any. */
export const bundledUntil = ({ account }: Memory, now: number) => (account?.access && endOf(account.bundledUntil) > now ? endOf(account.bundledUntil) : null);

export const isOpen = (memory: Memory, now: number) => appleOpen(memory, now) || accountOpen(memory, now);

/** When an app that is open now shuts by what is known, or null for never, such as for a free account. Time only ever takes access away. */
export function shutsAt(memory: Memory, now: number): number | null {
  const { apple, account } = memory;
  const ends = [...(apple?.subscriptions ?? []), ...(account?.subscriptions ?? [])].map(openUntil);
  if (account) ends.push(endOf(account.bundledUntil), account.at + LATE);
  return ends.filter((at) => at > now && !isOpen(memory, at)).sort((a, b) => a - b)[0] ?? null;
}

/** Everything to show on the account screen, one from each store. The phone knows best about Apple's. */
export function subscriptionsOf(memory: Memory): Subscription[] {
  const apple = memory.apple?.subscriptions ?? [];
  return [...apple, ...(memory.account?.subscriptions ?? memory.unpaid ?? []).filter((s) => s.store !== "app_store" || !apple.length)];
}

/** Payments that failed and that the store still tries. Buying again meanwhile could charge twice, so they have to be fixed instead. */
export const retrying = (memory: Memory, now: number) => subscriptionsOf(memory).filter((s) => s.paymentProblem && s.willRenew && now < s.expiresAt + RETRIES[s.store]);

/** What to keep of an account whose session ran out. */
export const unpaid = (memory: Memory, now: number) => retrying(memory, now).filter((s) => s.store === "stripe");

/** One of RevenueCat's subscriptions, with only the parts used here. */
export interface RevenueCatSubscription {
  store: string;
  productIdentifier: string;
  expiresDate: string | null;
  refundedAt: string | null;
  billingIssuesDetectedAt: string | null;
  unsubscribeDetectedAt: string | null;
  periodType: string;
}

const unix = (date: string | null) => (date ? Date.parse(date) / 1000 : null);

export const planOf = (product: string): Plan | null => (product.includes("yearly") ? "yearly" : product.includes("monthly") ? "monthly" : null);

/** Apple purchases only: the server answers for the website's, and knows sooner when one is withdrawn. */
export function applePurchases(all: RevenueCatSubscription[], at: number): AppleAnswer {
  const subscriptions = all.filter((s) => s.store === "APP_STORE" && s.expiresDate).map((s): Subscription => {
    const refunded = unix(s.refundedAt);
    return {
      store: "app_store",
      plan: planOf(s.productIdentifier),
      trial: s.periodType === "TRIAL",
      expiresAt: refunded ?? unix(s.expiresDate)!,
      // Not RevenueCat's own word for it, which is no as soon as a payment fails, though Apple still tries.
      willRenew: refunded === null && s.unsubscribeDetectedAt === null,
      paymentProblem: refunded === null && s.billingIssuesDetectedAt !== null,
    };
  });
  // Changing plan leaves the old one behind. The one that runs longest is the one in use.
  return { at, subscriptions: subscriptions.sort((a, b) => b.expiresAt - a.expiresAt).slice(0, 1) };
}

/** Reads back what was kept, or nothing when it can't be used. */
export function readMemory(text: string | null): Memory {
  try {
    const kept = JSON.parse(text ?? "") as Memory;
    if (kept && [kept.apple, kept.account].every((a) => !a || (typeof a.at === "number" && Array.isArray(a.subscriptions))) && Array.isArray(kept.unpaid ?? [])) {
      const { ordered, ...rest } = kept;
      return { ...NOTHING, ...rest, ...(typeof ordered?.at === "number" && (ordered.plan === "monthly" || ordered.plan === "yearly") && { ordered: { plan: ordered.plan, at: ordered.at, ...(ordered.left === true && { left: true }) } }) };
    }
  } catch {
    // Nothing kept yet, or a damaged file. The next answer replaces it.
  }
  return NOTHING;
}
