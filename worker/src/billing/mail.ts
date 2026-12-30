// The emails that only we can send. Receipts and reminders come from Link, which sells the website's
// subscriptions for us.
import { WITHDRAWAL_DAYS } from "./config.ts";

export interface MailConfig {
  key: string;
}

const FROM = "Pinpoints <pinpoints@ethanasm.me>";
const TIMEOUT_MS = 8_000;

export interface Mail {
  subject: string;
  text: string;
}

/** `key` stops a repeat within a day from sending a second one. */
export async function sendMail(mail: MailConfig, to: string, { subject, text }: Mail, key: string, fetchImpl: typeof fetch): Promise<void> {
  const res = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${mail.key}`, "content-type": "application/json", "idempotency-key": key },
    body: JSON.stringify({ from: FROM, to: [to], subject, text }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`the mail service answered ${res.status}`);
}

const moment = (unix: number) => `${new Date(unix * 1000).toLocaleString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC`;
const day = (unix: number) => new Date(unix * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const money = (amount: number, currency: string) => new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount / 100);

const END = "\n\nQuestions? Reply to this email.\n\nPinpoints\nhttps://pinpoints.ethanasm.me/account";

export const withdrawnMail = (at: number, refund: { amount: number; currency: string } | null, refunded: boolean, tooLate: boolean): Mail => ({
  subject: "You withdrew from your Pinpoints subscription",
  text: `We received your withdrawal on ${moment(at)}. Your Pinpoints subscription ended then, and you won't be charged again.\n\n${
    !refund ? (tooLate ? `Your last payment for it was more than ${WITHDRAWAL_DAYS} days before that, so it isn't refunded.` : "There was no payment to refund.")
      : `${refunded ? `We refunded your last payment of ${money(refund.amount, refund.currency)}` : `Your refund of ${money(refund.amount, refund.currency)} is on its way`} to the card or account you paid with. Your bank may take 5 to 10 days to show it.`}${END}`,
});

export const cancelledMail = (at: number, endsAt: number): Mail => ({
  subject: "Your Pinpoints subscription is cancelled",
  text: `You cancelled your Pinpoints subscription on ${moment(at)}. You can keep using it until ${day(endsAt)}, and you won't be charged again.${END}`,
});

export const chargedMail = (at: number, until: number): Mail => ({
  subject: "You can still withdraw from your Pinpoints subscription",
  text: `Your Pinpoints subscription was charged on ${day(at)}. You have ${WITHDRAWAL_DAYS} days to change your mind and get that payment back in full, until ${day(until)}.\n\nTo do that, sign in at https://pinpoints.ethanasm.me/account and choose "Withdraw from contract here", or reply to this email.${END}`,
});
