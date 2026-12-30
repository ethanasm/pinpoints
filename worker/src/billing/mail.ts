// The emails that only we can send. Receipts and the last reminder before a payment come from Link,
// which sells the website's subscriptions for us.
import { WITHDRAWAL_DAYS } from "./config.ts";
import type { Renewal } from "./stripe.ts";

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
    !refund ? (tooLate ? "The time to get your last payment for it back was over, so it isn't refunded." : "There was no payment to refund.")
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

const yearAfter = (unix: number) => {
  const date = new Date(unix * 1000);
  const month = date.getUTCMonth();
  date.setUTCFullYear(date.getUTCFullYear() + 1);
  // From 29 February, Stripe goes to the last day of the month.
  if (date.getUTCMonth() !== month) date.setUTCDate(0);
  return date.getTime() / 1000;
};

/** What a reminder has to say is in Part 3 of Schedule 23 to the UK's Digital Markets, Competition and Consumers Act 2024. */
export const renewsMail = ({ at, amount, currency, trial, last }: Renewal): Mail => {
  // In dollars the price is without tax and the last payment with it, so they can't be compared.
  const plusTax = currency === "usd";
  const price = `${money(amount, currency)}${plusTax ? " plus tax where it applies" : ", VAT included"}`;
  const more = last === null ? 0 : amount - last;
  const before = last === null ? "" : ` Your last payment was ${money(last, currency)}${plusTax ? ", with any tax" : more > 0 ? `, so this one is ${money(more, currency)} more` : more < 0 ? `, so this one is ${money(-more, currency)} less` : ", the same amount"}.`;
  return {
    subject: `Reminder: your Pinpoints subscription ${trial ? "starts charging" : "renews"} on ${day(at)}`,
    text: `${trial ? "Your free trial ends and your" : "Your"} yearly Pinpoints subscription renews by itself on ${day(at)}. You will then be charged ${price}, unless you cancel first.${before}\n\nThat pays for one year, and it is all you have to pay for that year. After that it renews every year for the same price until you cancel. The next payment would be on ${day(yearAfter(at))}.\n\nTo stop it, cancel before ${moment(at)}: sign in at https://pinpoints.ethanasm.me/account and choose "Manage subscription", or reply to this email. You can use Pinpoints until then, and you won't be charged.${END}`,
  };
};
