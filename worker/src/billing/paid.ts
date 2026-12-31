// Whether a website subscription is paid for. Only Stripe knows: once a payment has failed, RevenueCat
// refuses to read the subscription and goes on calling it healthy.
import { isOurProduct } from "./config.ts";
import type { Subscription } from "./store.ts";
import { isOpen, isOver, type StripeSubscription } from "./stripe.ts";

/** The one that a purchase on `product` is about: one that is paid for, then one that isn't over, then the newest. */
function choose(product: string, subs: StripeSubscription[]): StripeSubscription | undefined {
  const newest = (from: StripeSubscription[]) => [...from].sort((a, b) => b.created - a.created)[0];
  // One whose first payment never came through was never anything.
  const ours = subs.filter((s) => s.product !== null && isOurProduct(s.product) && !s.status.startsWith("incomplete"));
  const same = ours.filter((s) => s.product === product);
  const paid = (s: StripeSubscription) => isOpen(s) && s.refundedAt === null;
  // Paid for on the other plan, when the news of a switch is late.
  return newest(same.filter(paid)) ?? newest(ours.filter(paid)) ?? newest(same.filter((s) => !isOver(s))) ?? newest(same);
}

/**
 * `s` corrected by what Stripe has: `subs` are all the subscriptions of its customer. A failed payment
 * ends access at the end of the days that were paid for or promised, and it comes back once paid.
 * `was` is the stored row. Null when Stripe has nothing that this could be about.
 */
export function asStripeSays(s: Subscription, was: Subscription | undefined, subs: StripeSubscription[], now: number): Subscription | null {
  const sub = choose(s.productId, subs);
  if (!sub) return null;
  // Not RevenueCat's word: it can be late, and it doesn't say how much was given back.
  const { refundedAt } = sub;
  const until = (at: number) => Math.min(at, refundedAt ?? at);
  const about = { ...s, productId: sub.product!, startedAt: sub.created, refundedAt };
  if (isOpen(sub)) {
    return {
      ...about, isTrial: sub.status === "trialing", periodStartedAt: sub.startedAt, expiresAt: until(sub.endsAt), problemSince: null,
      willRenew: !sub.ends && refundedAt === null, cancelledAt: sub.ends ? sub.cancelledAt : null,
    };
  }
  const over = isOver(sub);
  const failed = !over || sub.unpaid;
  // Nothing was ever paid when it is the first payment after the trial that failed.
  const isTrial = sub.trialEndsAt !== null && sub.startedAt <= sub.trialEndsAt;
  // Stripe has already moved on to the period that isn't paid for, so its start is the end of what was.
  const end = failed ? sub.startedAt : Math.min(sub.endsAt, sub.endedAt ?? now);
  // Stripe tries a "past_due" one again, and nothing else.
  return {
    ...about, isTrial, expiresAt: Math.min(until(end), now),
    periodStartedAt: isTrial ? sub.created : Math.min(was?.periodStartedAt ?? s.periodStartedAt, sub.startedAt),
    problemSince: failed ? was?.problemSince ?? now : null, willRenew: sub.status === "past_due" && !sub.ends, cancelledAt: null,
  };
}
