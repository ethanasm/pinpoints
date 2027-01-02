// The page that sells Pinpoints, from the paid build on its own port. The server's answers are played here;
// worker/test has the server's own tests.
import { expect, test, type Page } from "@playwright/test";

const SITE = `http://localhost:${Number(process.env.E2E_PORT ?? 5180) + 1}`;
const DAY = 86_400;
const now = () => Math.floor(Date.now() / 1000);
const USD = { currency: "usd", taxIncluded: false, monthly: 199, yearly: 1999 };
const EUR = { currency: "eur", taxIncluded: true, monthly: 249, yearly: 2299 };
const PERSON = { signedIn: true, providers: ["google", "apple"], identities: [{ provider: "google", email: "sam@example.com" }], access: false, free: false, subscriptions: [] as object[], trialUsed: false, canSubscribe: true };
const PAID = (over: object = {}) => ({ ...PERSON, access: true, trialUsed: true, subscriptions: [{ store: "stripe", plan: "monthly", trial: true, expiresAt: now() + 9 * DAY, willRenew: true, paymentProblem: false, ...over }] });

/** Plays the server. `account` is read at each request, so a test can change it. */
async function server(page: Page, o: { account: object | (() => object); prices?: object; more?: Record<string, (body: Record<string, unknown>) => { status?: number; json: object }> }) {
  const asked: { path: string; method: string; body: Record<string, unknown> }[] = [];
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
    asked.push({ path, method: request.method(), body });
    const more = o.more?.[`${request.method()} ${path}`];
    if (more) return route.fulfill(more(body));
    if (path === "/api/account" && request.method() === "GET") return route.fulfill({ json: typeof o.account === "function" ? o.account() : o.account });
    if (path === "/api/billing/prices") return route.fulfill({ json: o.prices ?? USD });
    if (path === "/api/billing/refresh") return route.fulfill({ json: { access: false, pending: false } });
    return route.fulfill({ json: {} });
  });
  return asked;
}

// The last ones open the map.
test.beforeEach(({ page }) => page.route(/openfreemap/, (route) => route.abort()));

test("someone new sees what it costs and signs in, keeping the place they came for", async ({ page }) => {
  await server(page, { account: { signedIn: false, providers: ["google", "apple"], open: true } });
  await page.goto(`${SITE}/account?in=maui-us-hi`);
  await expect(page.getByText("Try it free for 14 days. After that it's $1.99 a month or $19.99 a year, plus tax where it applies.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Continue with Google" })).toHaveAttribute("href", "/api/auth/google?return=%2Faccount%3Fin%3Dmaui-us-hi");
  await expect(page.getByRole("link", { name: "Continue with Apple" })).toBeVisible();
  for (const name of ["Terms", "Privacy policy", "Support"]) await expect(page.getByRole("link", { name })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

/** The Worker shows this page at / too. The preview server has the map there. */
const atRoot = (page: Page) => page.route((url) => url.origin === SITE && url.pathname === "/", async (route) => route.fulfill({ response: await route.fetch({ url: `${SITE}/account.html` }) }));

test("the front page is the start screen, with signing in where the search is and nothing below the fold", async ({ page }) => {
  await atRoot(page);
  let answer = () => {};
  const waits = new Promise<void>((r) => { answer = r; });
  await server(page, { account: { signedIn: false, providers: ["google", "apple"], open: true } });
  await page.route("**/api/account", async (route) => { await waits; await route.fallback(); });
  const got: string[] = [];
  page.on("request", (request) => { got.push(new URL(request.url()).pathname); });
  await page.goto(`${SITE}/?in=maui-us-hi`);
  // The globe and the words don't wait for the server.
  await expect(page.getByRole("heading", { name: "Where are you headed?" })).toBeVisible();
  await expect(page.getByText("Find hotels by loyalty program, see which airlines fly there nonstop, and follow the long-distance trains, all on one map.")).toBeVisible();
  await expect(page.getByRole("region", { name: "The world, with a light wherever there are hotels" })).toBeVisible();
  answer();
  await expect(page.getByRole("link", { name: "Continue with Google" })).toHaveAttribute("href", "/api/auth/google?return=%2F%3Fin%3Dmaui-us-hi");
  for (const name of ["Continue with Google", "Continue with Apple", "Privacy policy"]) await expect(page.getByRole("link", { name })).toBeInViewport({ ratio: 1 });
  await expect(page.getByText(/^Not affiliated with, or endorsed by/)).toHaveCount(2);
  await expect(page.getByText(/^Not affiliated with, or endorsed by/).filter({ visible: true })).toHaveCount(1);
  await expect(page.getByRole("searchbox")).toHaveCount(0);
  await expect(page.getByRole("combobox")).toHaveCount(0);
  // Out to every edge.
  expect(await page.locator(".shell").evaluate((shell) => { const { x, y, width, height } = shell.getBoundingClientRect(); return [x, y, width - innerWidth, height - innerHeight]; })).toEqual([0, 0, 0, 0]);
  await page.waitForLoadState("networkidle");
  expect(got.filter((path) => path.startsWith("/data/")).map((path) => path.split("/").at(-1))).toEqual(["lights.json"]);
});

test("the front page scrolls in a window too low for it", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await server(page, { account: { signedIn: false, providers: ["google", "apple"], open: true } });
  await page.goto(`${SITE}/account`);
  for (const name of ["Continue with Apple", "Support"]) {
    await page.getByRole("link", { name }).scrollIntoViewIfNeeded();
    await expect(page.getByRole("link", { name })).toBeInViewport({ ratio: 1 });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("a window that is wide but low says what Pinpoints does, and scrolls from anywhere", async ({ page, browserName, isMobile }) => {
  test.skip(isMobile && browserName === "webkit", "It has no mouse wheel.");
  await page.setViewportSize({ width: 844, height: 330 });
  await server(page, { account: { signedIn: false, providers: ["google", "apple"], open: true } });
  await page.goto(`${SITE}/account?signin=failed`);
  await expect(page.getByText("Find hotels by loyalty program, see which airlines fly there nonstop")).toBeVisible();
  await expect(page.getByRole("status")).not.toBeEmpty();
  await expect(page.getByRole("link", { name: "Continue with Apple" })).toBeVisible();
  await page.mouse.move(700, 150);
  await page.mouse.wheel(0, 900);
  await expect(page.getByRole("link", { name: "Support" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("link", { name: "OpenStreetMap" }).filter({ visible: true })).toHaveCount(1);
});

test("the front page is whole without WebGL or prices", async ({ page }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await server(page, { account: { signedIn: false, providers: ["google"], open: true }, more: { "GET /api/billing/prices": () => ({ status: 500, json: {} }) } });
  await page.goto(`${SITE}/account`);
  await expect(page.getByText("Sign in to start, or to use the subscription you already have.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Continue with Google" })).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/\$|isn't loading/);
});

test("someone signed in leaves the globe for the plain page", async ({ page }) => {
  await atRoot(page);
  await server(page, { account: PERSON });
  await page.goto(`${SITE}/`);
  await expect(page.getByRole("heading", { name: "Try Pinpoints free for 14 days" })).toBeVisible();
  await expect(page.locator(".shell")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Privacy policy" }).filter({ visible: true }).last()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.classList.contains("night"))).toBe(false);
});

test("subscribing sends the plan and the price that the button showed", async ({ page }) => {
  const asked = await server(page, { account: PERSON, prices: EUR, more: { "POST /api/billing/checkout": () => ({ json: { url: "/support" } }) } });
  await page.goto(`${SITE}/account`);
  await expect(page.getByRole("button", { name: "Start free trial, then €2.49 a month" })).toBeVisible();
  await expect(page.getByText("withdraw from the contract here within 14 days")).toBeVisible();
  await page.getByRole("radio", { name: /Yearly/ }).check();
  await expect(page.getByText(/Your first payment of €22\.99, VAT included, is on that day/)).toBeVisible();
  await page.getByRole("button", { name: "Start free trial, then €22.99 a year" }).click();
  await page.waitForURL("**/support");
  expect(asked.find((a) => a.path === "/api/billing/checkout")!.body).toEqual({ plan: "yearly", trial: true, currency: "eur", amount: 2299 });
});

test("a price that changed is shown before anyone pays it", async ({ page }) => {
  let prices = USD;
  await server(page, { account: PERSON, more: { "POST /api/billing/checkout": () => { prices = { ...USD, monthly: 299 }; return { status: 409, json: {} }; }, "GET /api/billing/prices": () => ({ json: prices }) } });
  await page.goto(`${SITE}/account`);
  await page.getByRole("button", { name: "Start free trial, then $1.99 a month" }).click();
  await expect(page.getByRole("button", { name: "Start free trial, then $2.99 a month" })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Something changed");
});

test("someone in a country we don't sell to is told so, and can still sign in", async ({ page }) => {
  let account: object = { signedIn: false, providers: ["google"], open: true };
  await server(page, { account: () => account, more: { "GET /api/billing/prices": () => ({ status: 403, json: {} }) } });
  await page.goto(`${SITE}/account`);
  await expect(page.getByText("Pinpoints isn't sold on our website in your country yet.")).toBeVisible();
  await expect(page.getByText("Already subscribed? Sign in.")).toBeVisible();
  account = PERSON;
  await page.reload();
  await expect(page.getByRole("heading", { name: "Subscribe to Pinpoints" })).toBeVisible();
  await expect(page.getByText("Pinpoints isn't sold on our website in your country yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: /free trial|Subscribe and pay/ })).toHaveCount(0);
});

test("after paying it waits for the purchase and says so", async ({ page }) => {
  let access = false;
  await server(page, { account: () => (access ? PAID() : PERSON), more: { "POST /api/billing/refresh": () => { access = true; return { json: { access } }; } } });
  await page.goto(`${SITE}/account?subscribe=checking`);
  await expect(page.getByRole("status")).toHaveText("You're subscribed. Thank you!");
  await expect(page.getByRole("link", { name: "Open Pinpoints" })).toBeVisible();
  await expect(page.getByText("Your free trial ends on")).toBeVisible();
  expect(new URL(page.url()).search).toBe("");
});

/** As if they had pressed Subscribe here a while ago. */
const wentToPay = (page: Page) => page.addInitScript((at) => { if (!sessionStorage.getItem("went")) { localStorage.setItem("pinpoints-subscribing", String(at)); sessionStorage.setItem("went", "1"); } }, Date.now());

test("someone back from paying is thanked once, and goes on to the place they came for", async ({ page }) => {
  let access = false;
  await server(page, { account: () => (access ? PAID() : PERSON), more: {
    "POST /api/billing/checkout": () => ({ json: { url: "/account?subscribe=done" } }),
    "POST /api/billing/refresh": () => { access = true; return { json: { access } }; },
  } });
  await page.goto(`${SITE}/account?in=maui-us-hi`);
  await page.getByRole("button", { name: /Start free trial/ }).click();
  const thanks = page.getByRole("dialog", { name: "Thank you for subscribing" });
  await expect(thanks.getByText(/^Your free trial has started\. Your first payment is on .+, unless you cancel before then\.$/)).toBeVisible();
  await expect(page.getByText("You're subscribed. Thank you!")).toHaveCount(0);
  await expect(thanks.getByRole("link", { name: "Open Pinpoints" })).toHaveAttribute("href", "/?in=maui-us-hi");
  await thanks.getByRole("button", { name: "See my account" }).click();
  await expect(thanks).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
  await expect(thanks).toHaveCount(0);
});

test("someone who opens the map by themselves after paying is thanked there, once", async ({ page }) => {
  await server(page, { account: PAID({ trial: false }) });
  await wentToPay(page);
  await page.goto(`${SITE}/`);
  const thanks = page.getByRole("dialog", { name: "Thank you for subscribing" });
  await expect(thanks.getByText(/^Your subscription is running and renews on /)).toBeVisible();
  await thanks.getByRole("button", { name: "Done" }).click();
  await expect(thanks).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /^Where (are you headed|can you go)\?$/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("link", { name: "Account" })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(thanks).toHaveCount(0);
});

test("nobody is thanked for what they didn't buy here just now", async ({ page }) => {
  let account: object = PAID({ store: "app_store" });
  await server(page, { account: () => account });
  await wentToPay(page);
  const nobody = async () => {
    await page.goto(`${SITE}/account`);
    await expect(page.getByRole("heading", { name: "Subscription", exact: true })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };
  await nobody();
  account = PAID();
  await page.evaluate((at) => localStorage.setItem("pinpoints-subscribing", String(at)), Date.now() - 49 * 3_600_000);
  await nobody();
  await page.evaluate(() => localStorage.removeItem("pinpoints-subscribing"));
  await nobody();
});

test("a failed payment shows how to fix it, and sells nothing beside it", async ({ page }) => {
  let store = "stripe";
  await server(page, { account: () => ({ ...PAID({ store, trial: false, expiresAt: now() - DAY, paymentProblem: true }), access: false }) });
  await page.goto(`${SITE}/account`);
  await expect(page.getByRole("heading", { name: "Your payment didn't go through" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Fix the payment" })).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
  store = "app_store";
  await page.reload();
  await expect(page.getByRole("link", { name: "Fix the payment with Apple" })).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
});

const OWES = (over: object = {}) => ({ ...PAID({ trial: false, expiresAt: now() - DAY, paymentProblem: true, ...over }), access: false });
const PORTAL = { "POST /api/billing/portal": () => ({ json: { url: "https://billing.stripe.com/p/1" } }) };

/** Presses the button and waits for the payment page in its own tab. */
async function pay(page: Page) {
  await page.context().route("https://billing.stripe.com/**", (route) => route.fulfill({ contentType: "text/html", body: "<h1>Billing</h1>" }));
  await page.goto(`${SITE}/account`);
  await expect(page.getByText("then “Pay failed amount”")).toBeVisible();
  const opened = page.context().waitForEvent("page");
  await page.getByRole("button", { name: "Fix the payment" }).click();
  const tab = await opened;
  await tab.waitForURL("https://billing.stripe.com/p/1");
  expect(await tab.evaluate(() => window.opener === null)).toBe(true);
  await expect(page.getByText("When you've paid, come back to this tab.")).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/account");
}

test("a failed payment is paid in a new tab, and this one opens the map by itself", async ({ page }) => {
  let account: object = OWES();
  await server(page, { account: () => account, more: PORTAL });
  await pay(page);
  account = PAID({ trial: false });
  await page.waitForURL(`${SITE}/`, { timeout: 15_000 });
});

test("cancelling or signing out in the other tab is noticed too", async ({ page }) => {
  test.slow(); // The page looks every 6 seconds, three times over.
  let account: object = OWES();
  await server(page, { account: () => account, more: PORTAL });
  await pay(page);
  for (const paymentProblem of [true, false]) {
    account = OWES({ willRenew: false, paymentProblem });
    await expect(page.getByText("Your subscription has ended.")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("heading", { name: "Subscribe to Pinpoints" })).toBeFocused();
    account = OWES();
    await pay(page);
  }
  account = { signedIn: false, providers: ["google"], open: true };
  await expect(page.getByRole("link", { name: "Continue with Google" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});

test("where a new tab is blocked, the payment page opens in this one", async ({ page }) => {
  await page.addInitScript(() => { window.open = () => null; });
  await server(page, { account: OWES(), more: { "POST /api/billing/portal": () => ({ json: { url: "/support" } }) } });
  await page.goto(`${SITE}/account`);
  await page.getByRole("button", { name: "Fix the payment" }).click();
  await page.waitForURL("**/support");
});

test("a payment page that can't be opened leaves no empty tab", async ({ page, context }) => {
  await server(page, {
    account: OWES(),
    more: { "POST /api/billing/portal": () => ({ status: 503, json: {} }) },
  });
  await page.goto(`${SITE}/account`);
  await page.getByRole("button", { name: "Fix the payment" }).click();
  await expect(page.getByText("We couldn't open the page. Please try again.")).toBeVisible();
  await expect.poll(() => context.pages().length).toBe(1);
});

test("the address alone never says that someone paid", async ({ page }) => {
  await server(page, { account: { signedIn: false, providers: ["google"], open: true }, more: { "POST /api/billing/refresh": () => ({ status: 401, json: {} }) } });
  await page.goto(`${SITE}/account?subscribe=done`);
  await expect(page.getByRole("link", { name: "Continue with Google" })).toBeVisible();
  await expect(page.getByText("You're subscribed")).toHaveCount(0);
});

test("withdrawing takes a second step, then says what comes back", async ({ page }) => {
  const asked = await server(page, { account: PAID({ trial: false }), more: {
    "GET /api/billing/withdrawal": () => ({ json: { until: now() + 9 * DAY, refund: { amount: 249, currency: "eur" } } }),
    "POST /api/billing/withdrawal": () => ({ json: { at: now(), refund: { amount: 249, currency: "eur" }, emailed: true } }),
  } });
  await page.goto(`${SITE}/account`);
  const start = page.getByRole("button", { name: "Withdraw from contract here" });
  await start.click();
  await expect(page.getByText("You get your last payment of €2.49 back.")).toBeFocused();
  await page.getByRole("button", { name: "Keep my subscription" }).click();
  await expect(start).toBeFocused();
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.getByText("Deleting doesn't give your money back.")).toBeVisible();
  await page.getByRole("button", { name: "Keep my account" }).click();
  await expect(page.getByRole("button", { name: "Delete my account" })).toBeFocused();
  await start.click();
  expect(asked.some((a) => a.method === "POST")).toBe(false);
  await page.getByRole("button", { name: "Confirm withdrawal" }).click();
  await expect(page.getByRole("heading", { name: "You've withdrawn from the contract" })).toBeFocused();
  await expect(page.getByText("We've emailed you a confirmation.")).toBeVisible();
});

test("withdrawing isn't offered outside its time and places", async ({ page }) => {
  const asked = await server(page, { account: PAID(), more: { "GET /api/billing/withdrawal": () => ({ json: { until: null } }) } });
  await page.goto(`${SITE}/account`);
  await expect(page.getByRole("button", { name: "Manage subscription" })).toBeVisible();
  await expect.poll(() => asked.some((a) => a.path === "/api/billing/withdrawal")).toBe(true);
  await expect(page.getByRole("button", { name: /Withdraw/ })).toHaveCount(0);
});

test("deleting the account asks first, and a failure says so", async ({ page }) => {
  let status = 503;
  const asked = await server(page, { account: PAID({ store: "app_store" }), more: { "DELETE /api/account": () => ({ status, json: {} }) } });
  await page.goto(`${SITE}/account`);
  await expect(page.getByRole("link", { name: "Manage subscription with Apple" })).toBeVisible();
  await page.getByRole("button", { name: "Delete my account" }).click();
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.getByRole("status")).toContainText("may not have been deleted");
  status = 200;
  await page.getByRole("button", { name: "Delete my account" }).click();
  await page.waitForURL(`${SITE}/`);
  expect(asked.filter((a) => a.method === "DELETE")).toHaveLength(2);
});

test("nobody is asked to connect sign-ins, only to use the first one", async ({ page }) => {
  let account: object = { ...PERSON, identities: [{ provider: "apple", email: "x1@privaterelay.appleid.com" }] };
  await server(page, { account: () => account });
  await page.goto(`${SITE}/account`);
  await expect(page.getByText("If you signed in another way the first time, sign out and use that one.")).toBeVisible();
  account = PAID();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
  await expect(page.locator('a[href*="/api/auth/"]')).toHaveCount(0);
});

test("the note under the paid map links to the account, and isn't called free", async ({ page }) => {
  await page.goto(`${SITE}/`);
  await expect(page.getByRole("link", { name: "Account" })).toHaveAttribute("href", "/account");
  await page.getByRole("button", { name: "About and credits" }).click();
  await expect(page.getByText("A map of the hotels that belong to ten chains")).toBeVisible();
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /^Find hotels by loyalty program,(?!.*free)/);
});

for (const [side, start, open] of [["Hotels", "/", "/?in=tuscany-it"], ["Flights", "/?fly", "/?fly=SFO"], ["Trains", "/?train", "/?train=paris-fr"]] as const) test(`${side} leads to the account and signs out, from its start and from the map`, async ({ page }) => {
  let status = 500;
  const asked = await server(page, { account: PAID(), more: { "POST /api/auth/sign-out": () => ({ status, json: {} }) } });
  for (const address of [start, open]) {
    await page.goto(`${SITE}${address}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.getByRole("button", { name: "Your account" }).click();
    const menu = page.getByRole("dialog", { name: "Your account" });
    await expect(menu.getByRole("link", { name: "Account and subscription" })).toHaveAttribute("href", "/account");
    await expect(menu).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Your account" })).toBeFocused();
  }
  await page.getByRole("button", { name: "Your account" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("alert")).toHaveText("We couldn't sign you out. Please try again.");
  status = 200;
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL(`${SITE}/`);
  expect(asked.filter((a) => a.path === "/api/auth/sign-out")).toHaveLength(2);
});

test("on a phone on its side, the map's credits stay clear of the note", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto(`${SITE}/`);
  const credits = page.locator(".maplibregl-ctrl-attrib");
  await expect(credits).toBeVisible();
  // As long as they are once the map's own tiles are here.
  await credits.locator(".maplibregl-ctrl-attrib-inner").evaluate((inner) => { inner.textContent = "Hotels: All The Places, Overture Maps | OpenFreeMap © OpenMapTiles Data from OpenStreetMap"; });
  const note = (await page.locator(".foots").boundingBox())!;
  expect((await credits.boundingBox())!.x).toBeGreaterThanOrEqual(note.x + note.width);
});

test("turning the phone with the account menu open never leaves the page stuck", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${SITE}/?fly=SFO~ATH`);
  await expect(page.locator(".card")).toBeVisible();
  await page.getByRole("button", { name: "Your account" }).click();
  await expect(page.getByRole("dialog", { name: "Your account" })).toBeVisible();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  // The new look has one panel, and the card is in the place of the list and its links.
  const account = page.getByRole("link", { name: "Account" });
  if (process.env.PINPOINTS_NEXT !== "1") await expect(account).toBeVisible();
  await page.locator(".card").getByRole("button", { name: "Close" }).click();
  await expect(page.locator(".card")).toHaveCount(0);
  await expect(account).toBeVisible();
  // A window that only gets lower.
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.goto(`${SITE}/?fly=SFO~ATH`);
  await page.getByRole("button", { name: "Your account" }).click();
  await page.setViewportSize({ width: 1000, height: 450 });
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});

test("the free site has no account button", async ({ page }) => {
  for (const address of ["/", "/?in=tuscany-it"]) {
    await page.goto(address);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Your account" })).toHaveCount(0);
  }
});

test("where the law asks for it, Google waits for a yes", async ({ page }) => {
  let google = 0;
  await page.route("https://maps.googleapis.com/**", (route) => { google++; return route.abort(); });
  await page.route((url) => url.origin === SITE && url.pathname === "/", async (route) => {
    const page = await route.fetch();
    await route.fulfill({ response: page, body: (await page.text()).replace("<html ", "<html data-ask-google ") });
  });
  await page.goto(`${SITE}/?in=tuscany-it`);
  await page.locator(".row").first().click();
  const yes = page.getByRole("button", { name: "Show Google ratings and photos" });
  await expect(yes).toBeVisible();
  await expect(page.getByRole("link", { name: "Google Maps" })).toBeVisible();
  await page.waitForTimeout(700);
  expect(google).toBe(0);
  await yes.click();
  await expect(page.locator(".ask-google")).toHaveCount(0);
  await expect(page.locator(".card h2")).toBeFocused();
  await expect.poll(() => google).toBe(1);
});

test("until it opens, the front page has no prices and says who can sign in", async ({ page }) => {
  const asked = await server(page, { account: { signedIn: false, providers: ["google", "apple"], open: false } });
  await page.goto(`${SITE}/account?signin=not-open`);
  await expect(page.getByRole("status")).toContainText("only the people we invited can sign in");
  await expect(page.getByText("Pinpoints isn't open yet. If you were invited, sign in with the email address we invited.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Continue with Google" })).toBeVisible();
  expect(await page.locator("main").innerText()).not.toMatch(/\$|trial|subscri/i);
  expect(asked.map((a) => a.path)).not.toContain("/api/billing/prices");
});

test("a payment on its way is never sold again, also after closing the page and coming back", async ({ page }) => {
  let pending: boolean | undefined = true;
  const person = { ...PERSON, freeMap: true };
  let later = false;
  let account: object = person;
  const asked = await server(page, { account: () => account, more: { "POST /api/billing/refresh": () => (later ? { json: { access: false, later } } : pending === undefined ? { status: 503, json: {} } : { json: account === person ? { access: false, pending } : { access: true } }) } });
  await wentToPay(page);
  await page.goto(`${SITE}/account?explore=SFO`);
  const buy = page.getByRole("button", { name: /Start free trial|Subscribe and pay/ });
  await expect(page.getByRole("heading", { name: "Waiting for confirmation" })).toBeVisible();
  await expect(page.getByText("You won't need to pay again.")).toBeVisible();
  await expect(buy).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Back to your search" })).toHaveAttribute("href", "/?explore=SFO");
  await page.getByRole("button", { name: "Check purchase" }).click();
  await expect(page.getByRole("status")).toHaveText("Nothing has changed yet. It can take a few minutes.");
  // Another tab asked just before, twice: what is known stays.
  later = true;
  await page.getByRole("button", { name: "Check purchase" }).click();
  await expect.poll(() => asked.filter((a) => a.path === "/api/billing/refresh").length, { timeout: 15_000 }).toBeGreaterThan(3);
  await expect(page.getByRole("status")).toHaveText("Nothing has changed yet. It can take a few minutes.", { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Waiting for confirmation" })).toBeVisible();
  later = false;
  // Nobody can say: still nothing is sold.
  pending = undefined;
  await page.reload();
  await expect(page.getByRole("heading", { name: "We couldn't check your payment" })).toBeVisible();
  await expect(buy).toHaveCount(0);
  expect(asked.filter((a) => a.path === "/api/billing/checkout")).toEqual([]);
  // It goes through.
  account = PAID();
  pending = true;
  await page.getByRole("button", { name: "Check purchase" }).click();
  await expect(page.getByRole("dialog", { name: "Thank you for subscribing" })).toBeVisible();
});

test("coming back from a payment that isn't confirmed leads back to the search, where the map is open to all", async ({ page }) => {
  let free = true;
  await server(page, { account: () => ({ ...PERSON, freeMap: free }), more: { "POST /api/billing/refresh": () => ({ json: { access: false, pending: true } }) } });
  await page.clock.install();
  await page.goto(`${SITE}/account`);
  await page.evaluate(() => { sessionStorage.setItem("pinpoints-place", "/?explore=SFO"); localStorage.setItem("pinpoints-subscribing", String(Date.now())); });
  await page.goto(`${SITE}/account?subscribe=checking`);
  await expect(page.getByRole("heading", { name: "Checking your payment" })).toBeVisible();
  // It asks ten times, and each answer starts the next wait.
  await expect(async () => {
    await page.clock.runFor(6000);
    await expect(page.getByRole("heading", { name: "Waiting for confirmation" })).toBeVisible({ timeout: 200 });
  }).toPass({ intervals: [50] });
  await expect(page.getByRole("link", { name: "Back to your search" })).toHaveAttribute("href", "/?explore=SFO");
  free = false;
  await page.reload();
  await expect(page.getByRole("heading", { name: "Waiting for confirmation" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to your search" })).toHaveCount(0);
});

test("someone who came back without paying sees the plans again", async ({ page }) => {
  await server(page, { account: PERSON, more: { "POST /api/billing/refresh": () => ({ json: { access: false, pending: false } }) } });
  await wentToPay(page);
  await page.goto(`${SITE}/account`);
  await expect(page.getByRole("button", { name: /Start free trial/ })).toBeVisible();
  await expect(page.getByText("payment", { exact: false }).filter({ hasText: "check" })).toHaveCount(0);
});

test("a purchase made meanwhile somewhere else stops a second one", async ({ page }) => {
  let pending = false;
  await server(page, { account: PERSON, more: {
    "POST /api/billing/checkout": () => { pending = true; return { status: 409, json: {} }; },
    "POST /api/billing/refresh": () => ({ json: { access: false, pending } }),
  } });
  await page.goto(`${SITE}/account`);
  await page.getByRole("button", { name: /Start free trial/ }).click();
  await expect(page.getByRole("heading", { name: "Waiting for confirmation" })).toBeVisible();
});

test("a tab left open stops selling when another one goes to pay", async ({ page, context }) => {
  let pending = false;
  const answers = { account: PERSON, more: { "POST /api/billing/refresh": () => ({ json: { access: false, pending } }) } };
  const asked = await server(page, answers);
  await page.goto(`${SITE}/account`);
  const buy = page.getByRole("button", { name: /Start free trial/ });
  await expect(buy).toBeVisible();
  const other = await context.newPage();
  await server(other, answers);
  pending = true;
  await other.goto(`${SITE}/privacy`);
  await other.evaluate(() => localStorage.setItem("pinpoints-subscribing", String(Date.now())));
  await expect(page.getByRole("heading", { name: "Waiting for confirmation" })).toBeVisible();
  await expect(buy).toHaveCount(0);
  expect(asked.filter((a) => a.path === "/api/billing/checkout")).toEqual([]);
});

test("an older answer never brings the plans back while a payment is on its way", async ({ page }) => {
  let pending = false;
  await server(page, { account: PERSON, more: { "POST /api/billing/refresh": () => ({ json: { access: false, pending } }) } });
  await page.goto(`${SITE}/account`);
  const buy = page.getByRole("button", { name: /Start free trial/ });
  await expect(buy).toBeVisible();
  // Another tab goes to pay. This one is told of no payment, and then its next answer takes long.
  let held = (): void => {};
  let reads = 0;
  await page.route("**/api/account", async (route) => {
    if (++reads === 2) await new Promise<void>((done) => { held = done; });
    await route.fulfill({ json: PERSON });
  });
  await page.evaluate(() => {
    localStorage.setItem("pinpoints-subscribing", String(Date.now()));
    dispatchEvent(new StorageEvent("storage", { key: "pinpoints-subscribing", newValue: "1" }));
  });
  await expect.poll(() => reads).toBe(2);
  pending = true;
  await buy.click();
  await expect(page.getByRole("heading", { name: "Waiting for confirmation" })).toBeVisible();
  held();
  await page.waitForTimeout(500);
  await expect(page.getByRole("heading", { name: "Waiting for confirmation" })).toBeVisible();
  await expect(buy).toHaveCount(0);
});

test("once a check says there is no payment, the plans are back without asking again", async ({ page }) => {
  let pending = true;
  let asks = 0;
  await server(page, { account: { ...PERSON, beenToPay: true }, more: { "POST /api/billing/refresh": () => { asks++; return { json: { access: false, pending } }; } } });
  await page.goto(`${SITE}/account`);
  await expect(page.getByRole("heading", { name: "Waiting for confirmation" })).toBeVisible();
  pending = false;
  const before = asks;
  await page.getByRole("button", { name: "Check purchase" }).click();
  await expect(page.getByRole("heading", { name: /Try Pinpoints free/ })).toBeFocused();
  expect(asks).toBe(before + 1);
});

test("when all access ends on an open page, the plans come and the focus is on them", async ({ page }) => {
  const end = now() + 4;
  // The server's clock is a little behind.
  let over = false;
  await server(page, { account: () => (over ? PERSON : { ...PERSON, access: true, bundledUntil: end }) });
  await page.goto(`${SITE}/account`);
  await page.getByRole("link", { name: "Open Vacation Price Tracker" }).focus();
  await expect(page.getByText("Included with Vacation Price Tracker")).toHaveCount(0, { timeout: 10_000 });
  await expect(page.getByRole("heading", { name: "Your account" })).toBeFocused();
  over = true;
  await expect(page.getByRole("heading", { name: /Try Pinpoints free/ })).toBeVisible({ timeout: 10_000 });
});

test("the button asks about a payment before it opens another page to pay", async ({ page }) => {
  let pending = false;
  const asked = await server(page, { account: PERSON, more: { "POST /api/billing/refresh": () => ({ json: { access: false, pending } }), "POST /api/billing/checkout": () => ({ status: 500, json: {} }) } });
  await page.goto(`${SITE}/account`);
  const buy = page.getByRole("button", { name: /Start free trial/ });
  await expect(buy).toBeVisible();
  // As this same tab leaves it, which hears nothing of its own.
  await page.evaluate(() => localStorage.setItem("pinpoints-subscribing", String(Date.now())));
  // They gave up paying, so it goes on.
  await buy.press("Enter");
  await expect(page.getByRole("status")).toHaveText("We couldn't open the payment page. Please try again.");
  const tries = () => asked.filter((a) => a.path === "/api/billing/checkout").length;
  expect(tries()).toBe(1);
  pending = true;
  await buy.press("Enter");
  await expect(page.getByRole("heading", { name: "Waiting for confirmation" })).toBeFocused();
  expect(tries()).toBe(1);
});

test("an address that says the payment was cancelled isn't believed while one is on its way", async ({ page }) => {
  let pending = true;
  await server(page, { account: PERSON, more: { "POST /api/billing/refresh": () => ({ json: { access: false, pending } }) } });
  await wentToPay(page);
  await page.goto(`${SITE}/account?subscribe=cancelled`);
  await expect(page.getByRole("heading", { name: "Waiting for confirmation" })).toBeVisible();
  await expect(page.getByText("You haven't been charged.")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Waiting for confirmation" })).toBeVisible();
  pending = false;
  await page.goto(`${SITE}/account?subscribe=cancelled`);
  await expect(page.getByText("You haven't been charged.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Start free trial/ })).toBeVisible();
});

test("a payment that another tab goes to after a cancelled one is still asked about", async ({ page }) => {
  await server(page, { account: PERSON });
  await wentToPay(page);
  await page.goto(`${SITE}/account?subscribe=cancelled`);
  await expect(page.getByText("You haven't been charged.")).toBeVisible();
  const mark = () => page.evaluate(() => localStorage.getItem("pinpoints-subscribing"));
  expect(await mark()).toBeNull();
  const looked = page.waitForResponse("**/api/billing/refresh");
  await page.evaluate(() => {
    localStorage.setItem("pinpoints-subscribing", String(Date.now()));
    dispatchEvent(new StorageEvent("storage", { key: "pinpoints-subscribing", newValue: "1" }));
  });
  await looked;
  await page.waitForTimeout(300);
  expect(await mark()).not.toBeNull();
});

test("someone who signs in again is asked about a payment that this browser knows nothing of", async ({ page }) => {
  await server(page, { account: { ...PERSON, beenToPay: true }, more: { "POST /api/billing/refresh": () => ({ json: { access: false, pending: true } }) } });
  await page.goto(`${SITE}/account`);
  await expect(page.getByRole("heading", { name: "Waiting for confirmation" })).toBeVisible();
});

test("included access that ends leaves an open page at once, and the own plan stays", async ({ page }) => {
  const end = now() + 4;
  await page.setViewportSize({ width: 390, height: 400 });
  await server(page, { account: { ...PAID({ trial: false }), bundledUntil: end } });
  await page.goto(`${SITE}/account`);
  await expect(page.getByText("Check both renewals, so that you don't pay twice.")).toBeVisible();
  const button = page.getByRole("button", { name: "Delete my account" });
  await button.scrollIntoViewIfNeeded();
  // No answer when it ends.
  await page.route("**/api/account", (route) => route.abort());
  await expect(page.getByText("Check both renewals")).toHaveCount(0, { timeout: 10_000 });
  await expect(page.getByText("Included with Vacation Price Tracker")).toHaveCount(0);
  await expect(page.getByText("Monthly plan, paid on this website. Renews on")).toBeVisible();
  await expect(page.getByRole("button", { name: "Manage subscription" })).toBeVisible();
  // Someone who was only reading isn't taken anywhere.
  await expect(page.getByRole("heading", { name: "Your account" })).not.toBeFocused();
});

test("every source of access is there with its own end and where to manage it", async ({ page }) => {
  const until = now() + 40 * DAY;
  const day = new Date(until * 1000).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  let account: object = { ...PERSON, access: true, bundledUntil: until };
  await server(page, { account: () => account });
  await page.goto(`${SITE}/account`);
  await expect(page.getByText(`Included with Vacation Price Tracker. It opens Pinpoints until ${day}, and longer if that plan renews.`)).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Vacation Price Tracker" })).toBeVisible();
  await expect(page.getByText("so that you don't pay twice")).toHaveCount(0);
  account = PAID({ trial: false });
  Object.assign(account, { bundledUntil: until });
  await page.reload();
  await expect(page.getByText("Monthly plan, paid on this website. Renews on")).toBeVisible();
  await expect(page.getByText(`until ${day}`)).toBeVisible();
  await expect(page.getByText("Check both renewals, so that you don't pay twice.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Manage subscription" })).toBeVisible();
});

test("someone whose subscription ended is told so beside the plans", async ({ page }) => {
  await server(page, { account: { ...PERSON, trialUsed: true, subscriptions: [{ store: "stripe", plan: "yearly", trial: false, expiresAt: now() - 3 * DAY, willRenew: false, paymentProblem: false }] } });
  await page.goto(`${SITE}/account`);
  await expect(page.getByText(/^Yearly plan, paid on this website\. It ended on /)).toBeVisible();
  await expect(page.getByRole("button", { name: /Subscribe and pay/ })).toBeVisible();
});
