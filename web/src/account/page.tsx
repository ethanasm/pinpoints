// Signing in, subscribing and the account. The Worker shows this page at / to anyone without a
// subscription, and it is always at /account. What anyone may do is decided by the server.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { sayUncharged, wasLeft } from "../explore/left.ts";
import { forgetPaying, mayHavePaid, onPaying, wentToPay } from "./bought.ts";
import { atFront, Front } from "./front.tsx";
import { Thanks, toThank } from "./thanks.tsx";
import { buttonText, day, DAY, included, mapAddress, money, type Plan, type Prices, priceOf, type Provider, runs, SIGN_IN_RESULT, standing, type Subscription, terms, TRIAL_DAYS, TWICE, VPT } from "./words.ts";

interface SignedIn {
  signedIn: true;
  providers: Provider[];
  identities: { provider: Provider; email: string | null }[];
  access: boolean;
  free: boolean;
  subscriptions: Subscription[];
  trialUsed: boolean;
  canSubscribe: boolean;
  /** When access that comes with Vacation Price Tracker ends. */
  bundledUntil?: number;
  /** The map is open to everyone, and paying adds to it. */
  freeMap?: boolean;
  /** They have opened the payment page before, in any browser, so a payment may be on its way. */
  beenToPay?: boolean;
}
type Account = SignedIn | { signedIn: false; providers: Provider[]; /** Whether everyone may sign in. */ open: boolean };
/** `unrefunded` is how many of the subscriptions can no longer have their last payment given back. */
type Withdrawal = { until: number | null; refund?: { amount: number; currency: string } | null; subscriptions?: number; unrefunded?: number };
interface Withdrawn { at: number; refund: { amount: number; currency: string } | null; emailed: boolean }
interface Withdrawing { offer: Withdrawal | null; setOffer: (offer: Withdrawal) => void; done: (what: Withdrawn) => void }

const NAME: Record<Provider, string> = { google: "Google", apple: "Apple" };
const APPLE_SUBSCRIPTIONS = "https://apps.apple.com/account/subscriptions";
const HELP = "pinpoints@ethanasm.me";
const now = () => Date.now() / 1000;

/** This page shows everything that gives access, also what someone with their own doesn't need (worker/src/accounts/routes.ts). */
const ALL = { "x-pinpoints-ask": "all" };
const send = (path: string, method = "POST", body?: object) => fetch(path, { method, cache: "no-store", headers: ALL, signal: AbortSignal.timeout(30_000), ...(body && { body: JSON.stringify(body) }) });
async function read<T>(path: string): Promise<T> {
  const res = await send(path, "GET");
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Where the map was, to go back there after paying. Kept for this tab only. */
const PLACE = "pinpoints-place";
const keepPlace = () => { try { sessionStorage.setItem(PLACE, mapAddress(location.search)); } catch { /* Then it opens at the start. */ } };
function mapPlace(): string {
  // Explore leads here with its own address.
  if (new URLSearchParams(location.search).has("explore")) return mapAddress(location.search);
  try {
    const kept = sessionStorage.getItem(PLACE);
    if (location.pathname === "/account" && kept?.startsWith("/?")) return kept;
  } catch { /* The same. */ }
  return location.pathname === "/" ? mapAddress(location.search) : "/";
}

/** Whether Explore was left for this page in this tab. It was free to look at, so the way back to it needs no signing in. */
const fromExplore = () => location.pathname === "/account" && wasLeft(mapPlace().slice(1));
const Free = ({ text = "Use Pinpoints free" }: { text?: string }) => <a href={mapPlace()}>{mapPlace() === "/" ? text : "Back to your search"}</a>;

const Logo = ({ of }: { of: Provider }) => of === "google"
  ? <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" /><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" /><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" /><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" /></svg>
  : <svg viewBox="0 0 814 1000" aria-hidden="true"><path fill="currentColor" d="M788 341c-6 4-108 62-108 190 0 149 130 201 134 202-1 3-21 72-69 142-43 62-87 123-155 123s-86-40-164-40c-76 0-103 41-165 41s-106-57-155-127C49 790 0 663 0 541c0-194 126-297 250-297 66 0 121 43 163 43 39 0 101-46 176-46 29 0 131 3 199 100zM554 160c31-37 53-88 53-139 0-7-1-14-2-20-51 2-111 34-147 76-28 32-55 83-55 135 0 8 1 16 2 18 3 1 8 1 14 1 45 0 102-30 135-71z" /></svg>;

/** Links, not buttons: signing in is a trip to Google's or Apple's own page. */
const SignIn = ({ providers }: { providers: Provider[] }) => (
  <div class="ways">
    {providers.map((p) => (
      <a key={p} class={`way ${p}`} href={`/api/auth/${p}?${new URLSearchParams({ return: location.pathname + mapAddress(location.search).slice(1) })}`}>
        <Logo of={p} />Continue with {NAME[p]}
      </a>
    ))}
  </div>
);

/** A button that says it is working, and says so when it fails. */
function Act({ children, does, failed, class: name = "quiet", onFail }: { children: ComponentChildren; does: () => Promise<void>; failed: string; class?: string; onFail: (text: string) => void }) {
  const [busy, setBusy] = useState(false);
  const press = async () => {
    if (busy) return;
    setBusy(true);
    try { await does(); } catch { onFail(failed); }
    setBusy(false);
  };
  // Not `disabled`: a browser takes the focus off a button that is.
  return <button type="button" class={name} aria-disabled={busy} aria-busy={busy} onClick={() => void press()}>{children}</button>;
}

/** Puts the keyboard and the screen reader where the page has just changed. */
const focus = (to: HTMLElement | null) => to?.focus();
/** For when the button that had the focus is gone. */
const focusTop = () => requestAnimationFrame(() => focus(document.querySelector("h1")));

/** To be called before the page changes by itself, and its answer after. Nobody who had no focus to lose is taken to the top. */
const minding = () => {
  const had = document.activeElement !== document.body;
  return () => void requestAnimationFrame(() => { if (had && document.activeElement === document.body) focusTop(); });
};

/** They came back from paying, and no payment is there. It is only said beside the plans. */
const MISSING = "We found no payment for this account. If you paid while signed in another way, sign out and use that one.";
const NOT_SOLD = "Pinpoints isn't sold on our website in your country yet.";

function Plans({ account, prices, elsewhere, say, reload }: { account: SignedIn; prices: Prices | null; elsewhere: boolean; say: (text: string) => void; reload: (paid?: boolean) => Promise<unknown> }) {
  const [plan, setPlan] = useState<Plan>("monthly");
  const trial = !account.trialUsed;
  const again = () => reload(false).then(focusTop);
  // While the store is still trying to take a payment, a new subscription could be charged beside the old one.
  const problem = account.subscriptions.find((s) => s.paymentProblem && s.willRenew);
  const buy = async () => {
    // They went to pay in another tab, or came back from there.
    if (mayHavePaid() && (await reload(true)) !== "none") return void focusTop();
    const res = await send("/api/billing/checkout", "POST", { plan, trial, currency: prices!.currency, amount: prices![plan] });
    if (res.status === 409 || res.status === 403) {
      // They may have paid somewhere else just now.
      await reload(true);
      focusTop();
      return say("Something changed since this page opened. This is how it stands now.");
    }
    if (!res.ok) throw new Error();
    keepPlace();
    wentToPay();
    location.assign(((await res.json()) as { url: string }).url);
  };
  if (problem) {
    return (
      <>
        <h1 tabIndex={-1}>Your payment didn't go through</h1>
        <p>{standing(problem, now())}</p>
        <Manage of={problem} say={say} fixed={(access) => (access ? location.replace(mapPlace()) : void again())} />
        {problem.store === "app_store" && <p>To pay here instead, cancel it with Apple first.</p>}
      </>
    );
  }
  const ended = account.subscriptions.find((s) => !runs(s, now()));
  return (
    <>
      <h1 tabIndex={-1}>{trial && !elsewhere ? `Try Pinpoints free for ${TRIAL_DAYS} days` : "Subscribe to Pinpoints"}</h1>
      {ended && <p>{standing(ended, now())}</p>}
      {!account.canSubscribe || !prices
        ? <p>{elsewhere ? NOT_SOLD : "We can't take new subscriptions right now. Please try again later."}</p>
        : (
          <>
            <fieldset class="plans">
              <legend>Choose a plan</legend>
              {(["monthly", "yearly"] as const).map((p) => (
                <label key={p} class={p === plan ? "on" : ""}>
                  <input type="radio" name="plan" value={p} checked={p === plan} onChange={() => setPlan(p)} />
                  <b>{p === "yearly" ? "Yearly" : "Monthly"}</b><span>{priceOf(prices, p)}</span>
                </label>
              ))}
            </fieldset>
            <div class="terms">{terms(prices, plan, trial, now()).map((line) => <p key={line}>{line}</p>)}<p>By subscribing you agree to the <a href="/terms">terms</a>. The <a href="/privacy">privacy policy</a> says what we keep about you.</p></div>
            <Act class="solid wide" does={buy} failed="We couldn't open the payment page. Please try again." onFail={say}>{buttonText(prices, plan, trial)}</Act>
          </>
        )}
      {account.freeMap && <p><Free /></p>}
      <h2>Already subscribed?</h2>
      <p>If you signed in another way the first time, sign out and use that one.</p>
      <p>On iPhone, open Pinpoints and sign in there with this same account.</p>
    </>
  );
}

/** How often to look whether a failed payment has been made after all, and how many times. */
const LOOK_MS = 6000;
/** The server asks the stores for one person once in 5 seconds (worker/src/billing/routes.ts). */
const LATER_MS = 5500;
const LOOKS = 300;
const owes = (s: Subscription) => s.store === "stripe" && s.paymentProblem && s.willRenew;

/** `fixed` is called once they no longer owe a payment, with whether they have access. */
function Manage({ of, say, fixed }: { of: Subscription; say: (text: string) => void; fixed: (access: boolean) => void }) {
  /** Counts the times the payment page was opened, so that each one starts the looking again. */
  const [opened, setOpened] = useState(0);
  // Stripe's page leads nobody back here by itself, so this one stays open beside it and sees the payment.
  useEffect(() => {
    if (!opened) return;
    let [over, looking, looks] = [false, false, 0];
    const look = async () => {
      if (over || looking) return;
      looking = true;
      try {
        await send("/api/billing/refresh");
        const account = await read<Account>("/api/account");
        if (!over && !(account.signedIn && account.subscriptions.some(owes))) {
          over = true;
          setOpened(0);
          if (account.signedIn) say(account.subscriptions.some((s) => s.store === "stripe" && !s.paymentProblem && runs(s, now())) ? "Your payment went through. Thank you!" : "Your subscription has ended.");
          fixed(account.signedIn && account.access);
        }
      } catch { /* The next look may work. */ }
      looking = false;
    };
    // Behind another tab there's nobody to show it to. It looks as soon as they are back.
    const timer = setInterval(() => { if (!document.hidden && looks++ < LOOKS) void look(); }, LOOK_MS);
    const seen = () => { if (!document.hidden) void look(); };
    document.addEventListener("visibilitychange", seen);
    return () => { over = true; clearInterval(timer); document.removeEventListener("visibilitychange", seen); };
  }, [opened]);
  if (of.store === "app_store") return <a class={of.paymentProblem ? "solid" : "quiet"} href={APPLE_SUBSCRIPTIONS} target="_blank" rel="noopener noreferrer">{of.paymentProblem ? "Fix the payment with Apple" : "Manage subscription with Apple"}</a>;
  const url = async () => {
    const res = await send("/api/billing/portal");
    if (!res.ok) throw new Error();
    return ((await res.json()) as { url: string }).url;
  };
  const failed = "We couldn't open the page. Please try again.";
  if (!owes(of)) return <Act does={async () => location.assign(await url())} failed={failed} onFail={say}>Manage subscription</Act>;
  const pay = async () => {
    // Opened by the press itself, or the browser would block it.
    const tab = window.open("", "_blank");
    if (!tab) return location.assign(await url());
    try {
      tab.opener = null;
      tab.document.body.textContent = "Opening the payment page…";
      const to = await url();
      if (tab.closed) return;
      tab.location.replace(to);
      setOpened((n) => n + 1);
    } catch (err) {
      tab.close();
      throw err;
    }
  };
  return (
    <>
      <p>The payment page opens in a new tab. Choose your plan there, then “Pay failed amount”. Don't use “Pay now” in the list of invoices, because your plan would keep the old card.</p>
      <Act class="solid" does={pay} failed={failed} onFail={say}>Fix the payment</Act>
      <p class="beside" role="status">{opened > 0 && "When you've paid, come back to this tab. It updates by itself."}</p>
    </>
  );
}

function Withdraw({ offer, setOffer, say, done }: Withdrawing & { say: (text: string) => void }) {
  const [asking, setAsking] = useState(false);
  /** They said no, so the button that asked comes back with the focus on it. */
  const back = useRef(false);
  useEffect(() => { read<Withdrawal>("/api/billing/withdrawal").then(setOffer, () => say(`We couldn't check whether you can withdraw from the contract. Reload the page, or email ${HELP}.`)); }, []);
  if (!offer?.until) return null;
  const { refund, subscriptions = 1, unrefunded = 0 } = offer;
  const keep = () => { back.current = true; setAsking(false); };
  const last = day(offer.until - DAY);
  const act = async () => {
    const res = await send("/api/billing/withdrawal");
    if (!res.ok) throw new Error();
    done((await res.json()) as Withdrawn);
  };
  return asking
    ? (
      <div class="note">
        <p ref={focus} tabIndex={-1}><b>Withdraw from your contract?</b> {subscriptions > 1 ? `You have ${subscriptions} subscriptions on this website. All of them end now, and so does your access.` : "Your subscription ends now, and so does your access."} {refund ? `You get your last payment of ${money(refund.amount, refund.currency)} back.` : "There is no payment to give back."}{unrefunded > 0 && ` For ${unrefunded > 1 ? `${unrefunded} of them` : "one of them"}, the time to get the last payment back is over.`} We'll email you a confirmation.</p>
        <div class="acts">
          <Act class="solid" does={act} failed={`That may not have worked. Reload the page to see how it stands, or email ${HELP}.`} onFail={say}>Confirm withdrawal</Act>
          <button type="button" class="quiet" onClick={keep}>Keep my subscription</button>
        </div>
      </div>
    )
    : <p><button type="button" class="plain" ref={back.current ? focus : null} onClick={() => setAsking(true)}>Withdraw from contract here</button><br /><span class="soft">Until {last}</span></p>;
}

/**
 * They went to pay, and nobody can say yet that it worked, or that it didn't. Until then nothing is sold to them, also after
 * closing this page and coming back.
 */
function Waiting({ sure, freeMap, check, say }: { /** Stripe has the payment. */ sure: boolean; freeMap: boolean; check: () => Promise<"" | "sure" | "unsure">; say: (text: string) => void }) {
  useEffect(() => {
    let [looking, looks] = [false, 0];
    const look = async () => {
      if (looking || document.hidden || looks++ >= LOOKS) return;
      looking = true;
      await check();
      looking = false;
    };
    const timer = setInterval(() => void look(), LOOK_MS);
    return () => clearInterval(timer);
  }, []);
  return (
    <>
      <h1 tabIndex={-1}>{sure ? "Waiting for confirmation" : "We couldn't check your payment"}</h1>
      <p>{sure ? "We're checking your purchase. You won't need to pay again. This page updates by itself." : "If you paid, don't pay again. Check your connection, and we'll look again."}</p>
      <p><Act class="solid" does={async () => { say(""); const still = await check(); if (still) say(still === "sure" ? "Nothing has changed yet. It can take a few minutes." : "We still couldn't check."); }} failed="We couldn't check. Please try again." onFail={say}>Check purchase</Act></p>
      {freeMap && <p><Free text="Use Pinpoints free meanwhile" /></p>}
      <p>If it takes longer than an hour, email {HELP}.</p>
    </>
  );
}

function Yours({ account, say, reload, ...withdrawing }: Withdrawing & { account: SignedIn; say: (text: string) => void; reload: (paid?: boolean) => Promise<unknown> }) {
  const again = () => reload(false).then(focusTop);
  const bundled = account.bundledUntil !== undefined && account.bundledUntil > now();
  return (
    <>
      <h1 tabIndex={-1}>Your account</h1>
      <p><a class="solid" href={mapPlace()}>Open Pinpoints</a></p>
      <h2>Subscription</h2>
      {account.free && <p>This account doesn't need one.</p>}
      {bundled && (
        <div class="note">
          <p><b>Included with Vacation Price Tracker.</b> {included(account.bundledUntil!)}</p>
          <p><a class="quiet" href={VPT} target="_blank" rel="noopener noreferrer">Open Vacation Price Tracker</a></p>
        </div>
      )}
      {account.subscriptions.map((s) => <div class="note" key={s.store}><p>{standing(s, now())}</p><Manage of={s} say={say} fixed={() => void again()} /></div>)}
      {bundled && account.subscriptions.some((s) => s.willRenew && !s.paymentProblem && runs(s, now())) && <div class="note"><p>{TWICE}</p></div>}
      {account.subscriptions.filter((s) => runs(s, now())).length > 1 && <p>You have two subscriptions. Either one opens Pinpoints everywhere, so you can cancel the other.</p>}
      {account.subscriptions.some((s) => s.store === "stripe") && <Withdraw say={say} {...withdrawing} />}
    </>
  );
}

function You({ account, canWithdraw, say }: { account: SignedIn; canWithdraw: boolean; say: (text: string) => void }) {
  const [asking, setAsking] = useState(false);
  const back = useRef(false);
  const signOut = async () => {
    if (!(await send("/api/auth/sign-out")).ok) throw new Error();
    forgetPaying();
    location.replace("/");
  };
  const remove = async () => {
    if (!(await send("/api/account", "DELETE")).ok) throw new Error();
    forgetPaying();
    location.replace("/");
  };
  return (
    <>
      <h2>Sign-in</h2>
      <ul class="signed">{account.identities.map((i) => <li key={i.provider}><b>{NAME[i.provider]}</b> {i.email ?? "Email not shared"}</li>)}</ul>
      <div class="acts">
        <Act does={signOut} failed="We couldn't sign you out. Please try again." onFail={say}>Sign out</Act>
        {!asking && <button type="button" class="plain" ref={back.current ? focus : null} onClick={() => setAsking(true)}>Delete my account</button>}
      </div>
      {asking && (
        <div class="note">
          <p ref={focus} tabIndex={-1}><b>Delete your account?</b> This can't be undone. A subscription bought on this website ends at once.</p>
          {canWithdraw && <p><b>Deleting doesn't give your money back.</b> To get your last payment back, choose “Withdraw from contract here” first.</p>}
          <p>One bought through Apple goes on until you cancel it with Apple, so <a href={APPLE_SUBSCRIPTIONS} target="_blank" rel="noopener noreferrer">do that first</a>.</p>
          <p>We keep a code made from your sign-in, which doesn't show who you are, so that the free trial is used once.</p>
          <div class="acts">
            <Act class="solid" does={remove} failed="Your account may not have been deleted. Check your connection and try again." onFail={say}>Delete my account</Act>
            <button type="button" class="quiet" onClick={() => { back.current = true; setAsking(false); }}>Keep my account</button>
          </div>
        </div>
      )}
    </>
  );
}

export function AccountPage() {
  const [account, setAccount] = useState<Account | "loading" | "failed" | "off">("loading");
  const [prices, setPrices] = useState<Prices | null>(null);
  /** They are somewhere that the website doesn't sell. */
  const [elsewhere, setElsewhere] = useState(false);
  const [said, setSaid] = useState("");
  const [paying, setPaying] = useState(false);
  const [withdrawn, setWithdrawn] = useState<Withdrawn | null>(null);
  const [offer, setOffer] = useState<Withdrawal | null>(null);
  const [bought, setBought] = useState<Subscription | null>(null);
  const status = useRef<HTMLParagraphElement>(null);

  /** Whether they may have paid without it having opened anything. It stays what it was until the server says otherwise. */
  const [waiting, setWaiting] = useState<"" | "sure" | "unsure">("");
  const cancelled = useRef(false);
  /** Counts the times the page was read, and the last of them. */
  const turns = useRef(0);
  const newest = useRef<Promise<"none" | void> | undefined>(undefined);
  const known = useRef(waiting);
  known.current = waiting;
  /** Asks about a purchase that may be on its way, and says whether it still is. */
  const ask = async (): Promise<"" | "sure" | "unsure"> => {
    let res: Response | null = null;
    let found: { access?: boolean; pending?: boolean; later?: boolean } = {};
    for (let i = 0; i < 2; i++) {
      res = await send("/api/billing/refresh").catch(() => null);
      found = (res?.ok ? await res.json().catch(() => ({})) : {}) as typeof found;
      if (!found.later) break;
      await new Promise((r) => setTimeout(r, LATER_MS));
    }
    // Another tab asks too, and this one learned nothing new.
    if (found.later && known.current) return known.current;
    const { access, pending } = found;
    return access || res?.status === 401 || pending === false ? "" : pending ? "sure" : "unsure";
  };
  /** From `Waiting`: what it still waits for, or "" when it is over. */
  const checkPurchase = async (): Promise<typeof waiting> => {
    const turn = turns.current;
    const now = await ask();
    if (turn !== turns.current) return now;
    if (now) setWaiting(now);
    else {
      await load(false);
      focusTop();
    }
    return now;
  };

  /**
   * With `paid`, it asks about a purchase before anything is sold. "none" says that they have no access and no purchase on
   * its way. With `keep`, a page that couldn't be read again stays as it is. Several can be under way, and only the one
   * that began last changes the page. The others end as it does.
   */
  const load = (paid?: boolean, keep = false): Promise<"none" | void> => (newest.current = reload(++turns.current, paid, keep));
  const reload = async (turn: number, paid: boolean | undefined, keep: boolean): Promise<"none" | void> => {
    const late = () => turn !== turns.current;
    try {
      const res = await send("/api/account", "GET");
      if (late()) return newest.current;
      // Payment is switched off on this server.
      if (res.status === 404) return void setAccount("off");
      if (!res.ok) throw new Error();
      let next = (await res.json()) as Account;
      let still: typeof waiting = "";
      if (next.signedIn && (paid ?? (mayHavePaid() || next.beenToPay)) && !next.access && !next.subscriptions.some((s) => s.paymentProblem && s.willRenew)) {
        still = await ask();
        // It may have opened meanwhile.
        if (!still) next = await read<Account>("/api/account");
      }
      if (late()) return newest.current;
      // Before the prices are there, or a sale would show for a moment.
      if (still) setWaiting(still);
      if ((!next.signedIn && next.open) || (next.signedIn && !next.access && next.canSubscribe && !still)) {
        const asked = await send("/api/billing/prices", "GET").catch(() => null);
        const found = asked?.ok ? (await asked.json()) as Prices : null;
        if (late()) return newest.current;
        setPrices(found);
        setElsewhere(asked?.status === 403);
      }
      setWaiting(still);
      // They paid in another tab or on an iPhone since the server chose this page.
      if (next.signedIn && next.access && location.pathname === "/") return location.replace(mapAddress(location.search));
      // Once: a later look may find a payment that another tab went to since.
      const turnedBack = cancelled.current && next.signedIn && !next.access && !still;
      if (turnedBack) {
        cancelled.current = false;
        forgetPaying();
      }
      // Turned back from paying: what they were looking at is still free to look at, and says so itself.
      if (turnedBack && next.signedIn && next.freeMap && sayUncharged(mapPlace().slice(1))) return location.replace(mapPlace());
      setAccount(next);
      const thank = next.signedIn && next.access ? toThank(next.subscriptions) : null;
      if (thank) {
        setSaid("");
        setBought(thank);
      }
      if (next.signedIn && !next.access && !still) return "none";
    } catch {
      if (late()) return newest.current;
      if (!keep) setAccount("failed");
    }
  };

  /** What is for sale or open right now, for the looks below, which outlive a drawing of the page. */
  const shown = useRef({ selling: false, ends: [] as number[], load });
  const yours = typeof account === "object" && account.signedIn ? account : null;
  const until = yours?.access ? [yours.bundledUntil ?? 0, ...yours.subscriptions.filter((s) => runs(s, now())).map((s) => s.expiresAt + (s.willRenew && !s.paymentProblem ? DAY : 0))].filter((at) => at > now()) : [];
  shown.current = { selling: !!yours && !yours.access && !waiting && !paying && !withdrawn, ends: until, load };
  // A page that stays open: another tab can go to pay, and access can end.
  const [, redraw] = useState(0);
  useEffect(() => {
    let busy = false;
    const look = async () => {
      if (busy || document.hidden || !shown.current.selling) return;
      busy = true;
      const refocus = minding();
      await shown.current.load(undefined, true);
      busy = false;
      refocus();
    };
    const seen = () => void look();
    const stop = onPaying(seen);
    document.addEventListener("visibilitychange", seen);
    // Another window can be beside this one.
    addEventListener("focus", seen);
    // Back from the payment page with the browser's own button.
    const back = (e: PageTransitionEvent) => { if (e.persisted) seen(); };
    addEventListener("pageshow", back);
    return () => { stop(); document.removeEventListener("visibilitychange", seen); removeEventListener("focus", seen); removeEventListener("pageshow", back); };
  }, []);
  const next = Math.min(...until);
  useEffect(() => {
    if (!Number.isFinite(next)) return;
    const over = () => {
      if (now() < next) return;
      // While something else still gives access the page is right without an answer. Otherwise it has to find out.
      const refocus = minding();
      redraw((n) => n + 1);
      refocus();
      void shown.current.load(undefined, shown.current.ends.some((at) => at > next) || !!yours?.free).then(refocus);
    };
    // Timers can't wait longer than 24 days, and stand still while a computer sleeps.
    const timer = setTimeout(over, Math.min(Math.max(0, (next - now()) * 1000) + 50, 2 ** 31 - 1));
    document.addEventListener("visibilitychange", over);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", over); };
  }, [next]);
  // The server's clock can be a little behind this one. Then it still says yes, and is asked again.
  const spent = !!yours?.access && !yours.free && !until.length;
  const asks = useRef(0);
  useEffect(() => {
    if (!spent || asks.current++ >= 5) return;
    const timer = setTimeout(() => void shown.current.load().then(minding()), LOOK_MS);
    return () => clearTimeout(timer);
  }, [account, spent]);

  useEffect(() => {
    const query = new URLSearchParams(location.search);
    const [signin, subscribe] = [query.get("signin"), query.get("subscribe")];
    if (signin || subscribe) history.replaceState(null, "", location.pathname + mapAddress(location.search).slice(1));
    if (signin && Object.hasOwn(SIGN_IN_RESULT, signin)) setSaid(SIGN_IN_RESULT[signin]!);
    if (signin === "not-open") setSaid("Pinpoints isn't open yet, so only the people we invited can sign in. We haven't kept your email address.");
    // Also said by an old address, so it is only repeated once the server knows of no payment.
    if (subscribe === "cancelled") {
      cancelled.current = true;
      return void load(true).then((found) => { if (found === "none") setSaid("You haven't been charged."); });
    }
    if (subscribe !== "done" && subscribe !== "checking") return void load();
    // The address can say anything, so only the server's answer decides what is said about money.
    let stop = false;
    void (async () => {
      setPaying(true);
      let found = false;
      for (let i = 0; i < 10 && !stop; i++) {
        const res = await send("/api/billing/refresh").catch(() => null);
        if (res?.status === 401) break;
        if (res?.ok && ((await res.json()) as { access: boolean }).access) {
          setSaid("You're subscribed. Thank you!");
          found = true;
          break;
        }
        if (i < 9) await new Promise((r) => setTimeout(r, LOOK_MS));
      }
      if ((await load(!found)) === "none" && !stop) setSaid(MISSING);
      setPaying(false);
    })();
    return () => { stop = true; };
  }, []);
  // What was just said may be far from the button that led to it.
  useEffect(() => { if (said) status.current?.scrollIntoView({ block: "nearest" }); }, [said]);

  const visitor = typeof account === "object" && !account.signedIn ? account : null;
  if (!paying && !withdrawn && (visitor || (account === "loading" && atFront()))) {
    return (
      <Front said={said} status={status} prices={prices} notSold={elsewhere ? NOT_SOLD : ""}>
        {visitor && <><p>{!visitor.open ? "Pinpoints isn't open yet. If you were invited, sign in with the email address we invited." : elsewhere ? "Already subscribed? Sign in." : "Sign in to start, or to use the subscription you already have."}</p><SignIn providers={visitor.providers} />{fromExplore() && <p><Free /></p>}</>}
      </Front>
    );
  }

  const out = () => {
    if (withdrawn) {
      const { at, refund, emailed } = withdrawn;
      return (
        <>
          <h1 ref={focus} tabIndex={-1}>You've withdrawn from the contract</h1>
          <p>We received your withdrawal on {new Date(at * 1000).toLocaleString("en-US", { dateStyle: "long", timeStyle: "short" })}. Your subscription has ended.</p>
          <p>{refund ? `Your last payment of ${money(refund.amount, refund.currency)} goes back to the card or account you paid with. Your bank may take 5 to 10 days to show it.` : "There was no payment to give back."}</p>
          <p>{emailed ? "We've emailed you a confirmation." : "We'll email you a confirmation soon."}</p>
        </>
      );
    }
    if (paying) return <><h1>Checking your payment</h1><p>This usually takes a few seconds. You can leave this page open.</p></>;
    if (account === "loading") return <p class="soft">Loading…</p>;
    if (account === "off") return <><h1>There are no accounts right now</h1><p><a class="solid" href="/">Open Pinpoints</a></p></>;
    if (account === "failed") return <><h1 tabIndex={-1}>We couldn't load your account</h1><p>Check your connection and try again.</p><button type="button" class="solid" onClick={() => { setAccount("loading"); void load(); }}>Try again</button></>;
    if (!account.signedIn) return null;
    return <>{waiting ? <Waiting sure={waiting === "sure"} freeMap={!!account.freeMap} check={checkPurchase} say={setSaid} /> : account.access ? <Yours account={account} say={setSaid} reload={load} offer={offer} setOffer={setOffer} done={(what) => { setSaid(""); setWithdrawn(what); }} /> : <Plans account={account} prices={prices} elsewhere={elsewhere} say={setSaid} reload={load} />}<You account={account} canWithdraw={!!offer?.refund} say={setSaid} /></>;
  };
  return <><p class="said" role="status" ref={status}>{said}</p>{out()}{bought && <Thanks of={bought} map={mapPlace()} onClose={() => setBought(null)} />}</>;
}
