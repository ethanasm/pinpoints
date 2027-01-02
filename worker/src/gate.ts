// Who sees the map at / and who sees the page that sells it. Only the page is checked: its scripts and
// data are open, since the data is public in the repository and its licenses ask for that.
//
// With FREE_MAP on, everyone sees the map, and having access is having Pro: shared/pro.ts has what that adds.
import { accountsConfig } from "./accounts/config.ts";
import { cookie, reason, SESSION, sessionCookie } from "./accounts/http.ts";
import { AccountStore } from "./accounts/store.ts";
import type { Log } from "./axiom.ts";
import { Billing } from "./billing/access.ts";
import { type BillingEnv, billingConfig } from "./billing/config.ts";
import { asksFirst, countryOf } from "./billing/places.ts";
import { noteActivity } from "./usage.ts";

export interface GateDeps {
  fetch: typeof fetch;
  now: () => number;
  clock: () => number;
  log: Log;
  /** One of the site's own files. */
  file: (path: string) => Promise<Response>;
}

const SORRY = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>Pinpoints</title>
<body style="font:17px/1.5 system-ui,sans-serif;max-width:34em;margin:15vh auto;padding:0 20px"><h1>Pinpoints isn't available right now</h1>
<p>We couldn't check your subscription. Please try again in a few minutes. If it goes on, see <a href="/support">Support</a>.</p></body></html>`;

function page(body: string, status: number, cookies: string[]): Response {
  const headers = new Headers({
    "content-type": "text/html; charset=utf-8",
    // Two people on one address see two different pages.
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin",
    "content-security-policy": "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
  });
  for (const c of cookies) headers.append("set-cookie", c);
  return new Response(body, { status, headers });
}

/** Null when payment is off, or for anything but the map's own page. */
export async function handlePage(request: Request, env: BillingEnv, deps: GateDeps): Promise<Response | null> {
  const url = new URL(request.url);
  if ((url.pathname !== "/" && url.pathname !== "/index.html") || (request.method !== "GET" && request.method !== "HEAD")) return null;
  const everyone = env.FREE_MAP === "on";
  let open = false;
  let unchecked = false;
  let cookies: string[] = [];
  try {
    const accounts = accountsConfig(env);
    if (!accounts) return null;
    const now = deps.now();
    const token = cookie(request, SESSION);
    const session = token ? await new AccountStore(accounts.db).session(token, now) : null;
    if (session?.extended) cookies = [sessionCookie(token!)];
    if (session) {
      const { until, bundledUntil } = await new Billing(accounts, billingConfig(env, accounts), deps).access(session.userId, now);
      open = until !== null || bundledUntil !== null;
    }
    if (session && (open || everyone)) await noteActivity(accounts.db, session.userId, now, deps.log);
  } catch (err) {
    deps.log(JSON.stringify({ event: "page_failed", error: reason(err) }));
    if (!everyone) return page(SORRY, 503, []);
    // The free map needs nothing from accounts or payment, so it stays when they fail. Someone who was signed in may
    // have paid, so the page is told not to sell them anything.
    unchecked = cookie(request, SESSION) !== null;
  }
  try {
    const map = open || everyone;
    const file = await deps.file(map ? "/" : "/account");
    if (!file.ok) throw new Error(`the page answered ${file.status}`);
    const html = await file.text();
    const marks = map ? `${open ? "" : "data-free "}${unchecked ? "data-unchecked " : ""}${asksFirst(countryOf(request)) ? "data-ask-google " : ""}` : "";
    return page(html.replace("<html ", `<html ${marks}`), 200, cookies);
  } catch (err) {
    deps.log(JSON.stringify({ event: "page_failed", error: reason(err) }));
    return page(SORRY, 503, []);
  }
}
