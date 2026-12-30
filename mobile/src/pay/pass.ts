// Whether the app opens, from what Apple (through RevenueCat) and our server last said. Kept on the
// phone, so that a subscriber with no connection still gets in.
import type { Plan, Provider, Subscription } from "../../../web/src/account/words.ts";

export interface Identity { provider: Provider; email: string | null }

/** Apple purchases, whether or not anyone is signed in. */
export interface AppleAnswer { at: number; subscriptions: Subscription[] }

/** The account someone is signed in to. The server decides about everything it lists. */
export interface AccountAnswer extends AppleAnswer { id: string; identities: Identity[]; access: boolean; free: boolean }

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
}

export const NOTHING: Memory = { apple: null, account: null };

const DAY = 86_400;
/** A renewal can be reported late. The server allows the same. */
const LATE = DAY;
/** Someone travelling with no connection when it renews. As long as Apple gives a failed payment. */
const OFFLINE = 16 * DAY;

const endOf = (s: Subscription) => Math.max(s.expiresAt, s.graceUntil ?? 0);

/** Until when a subscription opens the app, by an answer from `at`. */
export function openUntil(s: Subscription, at: number): number {
  const end = endOf(s);
  if (!s.willRenew || s.paymentProblem) return end;
  // Asked since it ended, and it hadn't renewed. Or not asked, so nobody knows.
  return end + (at >= end ? LATE : OFFLINE);
}

export const appleOpen = (memory: Memory, now: number) => !!memory.apple?.subscriptions.some((s) => openUntil(s, memory.apple!.at) > now);

export function accountOpen({ account }: Memory, now: number): boolean {
  if (!account?.access) return false;
  // What the server said holds for a day, whatever its reasons were.
  return account.free || account.at + LATE > now || account.subscriptions.some((s) => openUntil(s, account.at) > now);
}

export const isOpen = (memory: Memory, now: number) => appleOpen(memory, now) || accountOpen(memory, now);

/** Everything to show on the account screen, one from each store. The phone knows best about Apple's. */
export function subscriptionsOf(memory: Memory): Subscription[] {
  const apple = memory.apple?.subscriptions ?? [];
  return [...apple, ...(memory.account?.subscriptions ?? []).filter((s) => s.store !== "app_store" || !apple.length)];
}

/** One of RevenueCat's subscriptions, with only the parts used here. */
export interface RevenueCatSubscription {
  store: string;
  productIdentifier: string;
  expiresDate: string | null;
  gracePeriodExpiresDate: string | null;
  refundedAt: string | null;
  billingIssuesDetectedAt: string | null;
  periodType: string;
  willRenew: boolean;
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
      graceUntil: refunded === null ? unix(s.gracePeriodExpiresDate) : null,
      willRenew: refunded === null && s.willRenew,
      paymentProblem: refunded === null && s.billingIssuesDetectedAt !== null,
    };
  });
  // Changing plan leaves the old one behind. The one that runs longest is the one in use.
  return { at, subscriptions: subscriptions.sort((a, b) => endOf(b) - endOf(a)).slice(0, 1) };
}

/** Reads back what was kept, or nothing when it can't be used. */
export function readMemory(text: string | null): Memory {
  try {
    const kept = JSON.parse(text ?? "") as Memory;
    if (kept && [kept.apple, kept.account].every((a) => !a || (typeof a.at === "number" && Array.isArray(a.subscriptions)))) return { ...NOTHING, ...kept };
  } catch {
    // Nothing kept yet, or a damaged file. The next answer replaces it.
  }
  return NOTHING;
}
