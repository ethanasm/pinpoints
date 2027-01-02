// Explore, which only the new look has and no site that is deployed (tools/site/next.ts). It is shown the small made-up map whose answers were worked out by hand.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { packCommittedFlights } from "../../tools/site/flights.ts";
import { packCommitted } from "../../tools/site/pack.ts";

const SITE = `http://localhost:${Number(process.env.E2E_PORT ?? 5180) + 2}`;
/** The same with accounts and payment, where Pro can come and go while a page is open. */
const PAID = `http://localhost:${Number(process.env.E2E_PORT ?? 5180) + 3}`;
const atlas = join(import.meta.dirname, "atlas");
const { files } = packCommittedFlights(join(atlas, "one"))!;
/** Where New York has two airports with flights from San Francisco. */
const metro = packCommittedFlights(join(atlas, "metro"))!.files;
const metroHotels = packCommitted(join(atlas, "metro")).files;
const { april } = (JSON.parse(readFileSync(join(atlas, "expected.json"), "utf8")) as { later: { april: Record<string, { high: number; rain: number } | null> } }).later;
const year = (value: number) => Array.from({ length: 12 }, () => value);
const climate = {
  format: 1, license: "", source: "", years: [1991, 2020], built: "2027-01-01",
  airports: Object.entries(april).flatMap(([code, m]) => (m ? [[code, year(Math.round(((m.high - 32) / 1.8) * 10)), year(m.rain), null]] : [])),
};

/** `free` is how the server marks the page of someone without Pro. */
async function open(page: Page, at: string, { free = false, bare = false, site = SITE, from = files } = {}): Promise<void> {
  if (free) await page.route((url) => url.pathname === "/", async (route) => { const response = await route.fetch(); await route.fulfill({ response, body: (await response.text()).replace("<html", "<html data-free") }); });
  await page.route(/\/data\/flights-\w+\/(\w+\.json)/, (route) => { const name = route.request().url().split("/").at(-1)!; return bare && name === "filters.json" ? route.fulfill({ status: 404 }) : route.fulfill({ contentType: "application/json", body: from.get(name)! }); });
  await page.route("**/data/climate.json", (route) => (bare ? route.fulfill({ status: 404 }) : route.fulfill({ json: { version: "x", built: "", path: "/data/climate-x/climate.json", airports: 2 } })));
  await page.route("**/data/climate-x/climate.json", (route) => route.fulfill({ json: climate }));
  await page.goto(`${site}/${at}`);
}
test.use({ locale: "en-US" });
test.beforeEach(async ({ page }) => {
  await page.route(/openfreemap/, (route) => route.abort());
  await page.clock.setFixedTime("2026-12-28T12:00:00Z");
});

/** Nothing lies over the middle of it. */
const seen = (at: Locator) => expect.poll(() => at.evaluate((e) => { const { left, top, width, height } = e.getBoundingClientRect(); const on = document.elementFromPoint(left + width / 2, top + height / 2); return !!on && (e.contains(on) || on.contains(e)); })).toBe(true);
const title = (page: Page) => page.locator(".title h1");
const rows = (page: Page) => page.locator(".panel .list .row");
const places = (page: Page) => rows(page).evaluateAll((all) => all.map((row) => (row as HTMLElement).dataset["place"]).sort());
const chip = (page: Page, name: string | RegExp) => page.getByRole("group", { name: "Filters" }).getByRole("button", { name });
const menu = (page: Page) => page.getByRole("dialog");
const narrow = (page: Page) => page.viewportSize()!.width < 1000;
const filters = (page: Page) => page.getByRole("button", { name: /^Filters/ });
type Filter = "Hotel programs" | "Flight time" | "Typical weather";
const CHIP: Record<Filter, string> = { "Hotel programs": "Any hotel program", "Flight time": "Any flight time", "Typical weather": "Any month" };
/** Opens one filter: by its chip, or on a phone by way of the list of them all. */
async function filter(page: Page, name: Filter, chipped: string | RegExp = CHIP[name]): Promise<void> {
  if (!narrow(page)) return chip(page, chipped).click();
  await filters(page).click();
  await menu(page).getByRole("button", { name }).click();
}
/** Which of them are offered. */
async function offers(page: Page, has: Filter[]): Promise<void> {
  if (narrow(page)) await filters(page).click();
  for (const name of ["Flight time", "Typical weather"] as const) {
    const at = narrow(page) ? menu(page).getByRole("button", { name }) : chip(page, CHIP[name]);
    await (has.includes(name) ? expect(at).toBeVisible() : expect(at).toHaveCount(0));
  }
  if (narrow(page)) { await page.keyboard.press("Escape"); await expect(filters(page)).toBeFocused(); }
}
const done = (page: Page) => menu(page).getByRole("button", { name: /^See \d/ }).click();

test("the site that people get has no Explore", async ({ page }) => {
  test.skip(process.env.PINPOINTS_NEXT === "1", "every site has it then");
  await page.goto("/?explore=SFO");
  await expect(page.getByRole("heading", { name: "Where are you headed?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Explore" })).toHaveCount(0);
});

test("a first visit starts in Explore, and the hotels have a start of their own", async ({ page }) => {
  const [explore, hotels] = ["Where can you go?", "Where are you headed?"].map((name) => page.getByRole("heading", { name })) as [Locator, Locator];
  const tab = (name: string) => page.getByLabel("What to look for").getByRole("button", { name });
  await open(page, "");
  await expect(explore).toBeVisible();
  await expect(tab("Explore")).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "San Francisco · SFO" }).click();
  await expect(title(page)).toHaveText("4 nonstop destinations");
  await page.goBack();
  await expect(explore).toBeVisible();
  await expect(page).toHaveURL(`${SITE}/`);
  await tab("Hotels").click();
  await expect(hotels).toBeVisible();
  await page.reload();
  await expect(hotels).toBeVisible();
  await page.getByRole("button", { name: /^Tuscany/ }).click();
  await expect(title(page)).toContainText("hotels in Tuscany");
  await page.getByRole("button", { name: "Pinpoints, start again" }).click();
  await expect(hotels).toBeVisible();
  await expect(page).toHaveURL(`${SITE}/?hotels`);
  for (let i = 0; i < 3; i++) await page.goBack();
  await expect(explore).toBeVisible();
});

test("a link from before Explore opens what it always did", async ({ page }) => {
  await open(page, "?in=tuscany-it&chain=hilton");
  await expect(title(page)).toContainText("in Tuscany");
  for (const [at, heading] of [["?chain=hyatt", "Where are you headed?"], ["?in=gone", "Where are you headed?"], ["?fly", "Where can you fly nonstop?"], ["?train", "Where can you go by train?"], ["?utm_source=mail", "Where can you go?"]] as const) {
    await page.goto(`${SITE}/${at}`);
    await expect(page.getByRole("heading", { name: heading }), at).toBeVisible();
  }
});

test("the first screen can be used before the flights are here", async ({ page }) => {
  let send = () => {};
  const held = new Promise<void>((ready) => { send = ready; });
  // Asked last, so this one is asked first and then hands on to the made-up map.
  await open(page, "?in=tuscany-it");
  await page.route(/\/data\/flights-\w+\/routes\.json/, async (route) => { await held; await route.fallback(); });
  await page.goto(SITE);
  await page.getByRole("button", { name: "San Francisco · SFO" }).click();
  await expect(page.getByText("Loading flights…")).toBeVisible();
  await expect(page).toHaveURL(`${SITE}/?explore=SFO`);
  send();
  await expect(title(page)).toHaveText("4 nonstop destinations");
  await expect(title(page)).toBeFocused();
});

test("the focus stays on an example when the rest of Explore comes", async ({ page }) => {
  let send = () => {};
  const held = new Promise<void>((ready) => { send = ready; });
  await open(page, "?in=tuscany-it");
  // All code but what the page starts with.
  await page.route(/\/assets\/app-[^/]+\.js$/, async (route) => { await held; await route.fallback(); });
  // Safari counts code that is asked for early as part of the page, which then is never done loading.
  await page.goto(SITE, { waitUntil: "commit" });
  const example = page.getByRole("button", { name: "San Francisco · SFO" });
  await example.focus();
  await expect(page.getByText("Flights tracked")).toHaveCount(0);
  send();
  await expect(page.getByText("Flights tracked")).toBeVisible();
  await expect(example).toBeFocused();
});

test("with flights too old to go by, the hotels come first again", async ({ page }) => {
  await open(page, "");
  await expect(page.getByRole("heading", { name: "Where can you go?" })).toBeVisible();
  await page.clock.setFixedTime("2027-06-01T12:00:00Z");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Where are you headed?" })).toBeVisible();
  await page.goto(`${SITE}/?explore`);
  await expect(page.getByText("Flights are out of date.")).toBeVisible();
});

test("from the tab and one tap to everywhere nonstop, and back", async ({ page }) => {
  await open(page, "?hotels");
  await page.getByLabel("What to look for").getByRole("button", { name: "Explore" }).click();
  await expect(page.getByRole("heading", { name: "Where can you go?" })).toBeVisible();
  await page.getByRole("button", { name: "San Francisco · SFO" }).click();
  await expect(title(page)).toHaveText("4 nonstop destinations");
  expect(await places(page)).toEqual(["DEN", "HNL", "ORD", "SEA"]);
  await rows(page).filter({ hasText: "Denver" }).click();
  await expect(page.locator(".card h2")).toBeFocused();
  await expect(page).toHaveURL(/\?explore=SFO&to=DEN$/);
  await page.keyboard.press("Escape");
  await expect(page.locator(".card")).toHaveCount(0);
  await expect(rows(page).filter({ hasText: "Denver" })).toBeFocused();
  await page.goBack();
  await expect(page.locator(".card h2")).toHaveText("Denver");
});

test("two programs, two people, a time and the weather, one after another", async ({ page }) => {
  await open(page, "?explore=SFO");
  await filter(page, "Hotel programs");
  for (const name of ["Marriott Bonvoy", "World of Hyatt"]) await menu(page).getByRole("checkbox", { name: new RegExp(name.split(" ").find((w) => /Marriott|Hyatt/.test(w))!) }).click();
  await done(page);
  await (narrow(page) ? expect(page.locator(".title p")).toHaveText("Marriott or Hyatt") : expect(chip(page, "Marriott or Hyatt")).toBeVisible());
  await expect(title(page)).toHaveText("3 destinations fit");
  await page.getByRole("button", { name: /2nd city/ }).click();
  await page.keyboard.type("boston");
  await page.getByRole("option", { name: /Boston/ }).click();
  await expect(page.getByRole("group", { name: "Leaving from" })).toContainText("Boston · BOS");
  await filter(page, "Flight time");
  await menu(page).getByRole("radio", { name: "6h or less" }).click();
  if (narrow(page)) await done(page);
  await expect(title(page)).toHaveText("2 destinations fit");
  expect(await places(page)).toEqual(["DEN", "ORD"]);
  await filter(page, "Typical weather");
  await menu(page).getByRole("button", { name: "April" }).click();
  await expect(title(page)).toHaveText("2 destinations fit");
  await menu(page).getByRole("checkbox", { name: /^Warm/ }).click();
  await menu(page).getByRole("checkbox", { name: /^Dry/ }).click();
  await done(page);
  expect(await places(page)).toEqual(["DEN"]);
  await expect(page).toHaveURL(/\?explore=SFO~BOS&chain=marriott~hyatt&most=360&month=4&warm&dry$/);
  await expect(rows(page)).toContainText("Avg 72°F");
  await expect(page.locator(".list .typical")).toContainText("Averages of 1991–2020, not a forecast. Meteostat (CC BY 4.0)");
  await page.reload();
  await expect(title(page)).toHaveText("1 destination fits");
  await page.getByRole("button", { name: "Remove Boston" }).click();
  await expect(page.getByRole("group", { name: "Leaving from" })).toHaveCount(0);
});

test("without Pro the count is the real one, and the way back is free", async ({ page }) => {
  await open(page, "?explore=SFO&chain=hyatt&most=360", { free: true });
  await expect(title(page)).toHaveText("2 destinations match (showing all 2)");
  const pro = page.getByRole("region", { name: "Pinpoints Pro" });
  await expect(pro.getByRole("link")).toHaveCount(0);
  await page.goto(`${SITE}/?explore=SFO&most=360`);
  await expect(title(page)).toHaveText("Showing 3 of 4 matches");
  await expect(rows(page)).toHaveCount(3);
  await expect(pro.getByRole("link", { name: "Unlock all 4 matches with Pro" })).toHaveAttribute("href", "/account?explore=SFO&most=360");
  await pro.getByRole("button", { name: "Return to Free Atlas" }).click();
  await expect(title(page)).toHaveText("4 nonstop destinations");
  await expect(page).toHaveURL(/\?explore=SFO$/);
  await expect(pro).toHaveCount(0);
  // What was pressed has gone, so the focus is on the title, and Back brings the search back.
  await expect(title(page)).toBeFocused();
  await page.goBack();
  await expect(title(page)).toHaveText("Showing 3 of 4 matches");
  await expect(pro).toContainText("Part of Pro: flight time.");
  await filter(page, "Flight time", "6h or less");
  await page.keyboard.press("Escape");
  await filter(page, "Hotel programs");
  await expect(menu(page).getByRole("button", { name: "See 3 of 4 destinations" })).toBeVisible();
});

test("going back to what is free starts the longer list from its top, and Back and a filter leave it where it was", async ({ page, isMobile }) => {
  test.skip(!isMobile, "a wide screen has room for all of these");
  await page.setViewportSize({ width: 390, height: 560 });
  await open(page, "?explore=SFO&most=360", { free: true });
  const back = page.getByRole("button", { name: "Return to Free Atlas" });
  const down = () => page.locator(".panel .list").evaluate((list) => list.scrollTop);
  for (const press of [() => back.tap(), async () => { await back.focus(); await page.keyboard.press("Enter"); }]) {
    await back.scrollIntoViewIfNeeded();
    expect(await down()).toBeGreaterThan(40);
    await press();
    await expect(title(page)).toHaveText("4 nonstop destinations");
    await expect(title(page)).toBeFocused();
    await expect.poll(down).toBe(0);
    await page.goBack();
    await expect(title(page)).toHaveText("Showing 3 of 4 matches");
  }
  const last = rows(page).last();
  await last.scrollIntoViewIfNeeded();
  const at = await down();
  expect(at).toBeGreaterThan(40);
  await last.tap();
  await expect(page.locator(".card h2")).toBeFocused();
  await page.goBack();
  await expect.poll(down).toBe(at);
});

test("a second place that is part of the first says that it is there, and clearing the filters keeps both", async ({ page }) => {
  await open(page, "?explore=ZZZ~SFO&most=360");
  await expect(page).toHaveURL(/\?explore=SFO&most=360$/);
  await page.getByRole("button", { name: /2nd city/ }).click();
  await page.keyboard.type("san francisco");
  await expect(page.getByText("We couldn't find")).toHaveCount(0);
  await page.getByRole("option", { name: /San Francisco.*Added/ }).click();
  await expect(title(page)).toBeFocused();
  await expect(page).toHaveURL(/\?explore=SFO&most=360$/);
  await page.getByRole("button", { name: /2nd city/ }).click();
  await page.getByRole("combobox").fill("boston");
  await page.getByRole("option", { name: /Boston/ }).click();
  if (narrow(page)) { await filters(page).click(); await menu(page).getByRole("button", { name: "Clear all" }).click(); await done(page); }
  else await chip(page, "Clear").click();
  await expect(page).toHaveURL(/\?explore=SFO~BOS$/);
  await expect(narrow(page) ? filters(page) : title(page)).toBeFocused();
});

test("with a place open, choosing one that is there already leads back to the card", async ({ page }) => {
  await open(page, "?explore=SFO&to=DEN");
  await expect(page.locator(".card h2")).toHaveText("Denver");
  await page.getByRole("button", { name: /2nd city/ }).click();
  await page.keyboard.type("san francisco");
  await expect(page.getByRole("option", { name: /Added/ })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.locator(".card h2")).toBeFocused();
});

test("flights that don't come can be tried again, and the filters come with them", async ({ page }) => {
  await open(page, "?explore=SFO");
  let down = true;
  await page.route(/\/data\/(flights-\w+\/|climate)/, (route) => (down ? route.abort() : route.fallback()));
  await page.reload();
  await expect(page.getByText("We couldn't load the flights.")).toBeVisible();
  down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(title(page)).toHaveText("4 nonstop destinations");
  await offers(page, ["Flight time", "Typical weather"]);
});

for (const tablet of [false, true]) test(`for two people the times come before the airlines${tablet ? ", on a tablet too" : ""}`, async ({ page, isMobile }) => {
  if (tablet) await page.setViewportSize(isMobile ? { width: 820, height: 1180 } : { width: 1024, height: 768 });
  await open(page, "?explore=SFO~BOS&to=DEN");
  const card = page.locator(".card");
  await expect(card.getByRole("row")).toHaveText([/Arrive at\s*From SFO\s*From BOS/, /DEN\s*2h 30m\s*4h 30m/]);
  await expect(card.getByRole("table")).toBeInViewport({ ratio: 1 });
  await expect(card.locator(".carriers")).toHaveCount(0);
  const show = card.getByRole("button", { name: "Show airlines to DEN" });
  const hide = card.getByRole("button", { name: "Hide airlines to DEN" });
  await show.focus();
  await expect(show).toHaveAttribute("aria-expanded", "false");
  for (const key of ["Enter", "Space"]) {
    await page.keyboard.press(key);
    await expect(hide).toBeFocused();
    await expect(hide).toHaveAttribute("aria-expanded", "true");
    await expect(card.locator(".carriers")).toHaveText([/From San Francisco, SFO\s*United/, /From Boston, BOS\s*United/]);
    await page.keyboard.press(key);
    await expect(show).toBeFocused();
    await expect(show).toHaveAttribute("aria-expanded", "false");
    await expect(card.locator(".carriers")).toHaveCount(0);
  }
  // Leave the disclosure open to check that changing places resets it.
  await page.keyboard.press("Enter");
  await expect(hide).toBeFocused();
  await expect(card.locator(".carriers")).toHaveCount(2);
  // One airport has nothing to compare, and the next place starts shut.
  await expect(card.getByRole("button", { name: "Compare separate arrivals" })).toHaveCount(0);
  await page.getByRole("button", { name: "Next place" }).click();
  await expect(card.locator(".carriers")).toHaveCount(0);
});

test("when nothing fits, what was asked can be loosened one thing at a time", async ({ page }) => {
  await open(page, "?explore=SFO~BOS&chain=hyatt&most=10");
  await expect(title(page)).toHaveText("0 destinations match these filters");
  await page.getByRole("button", { name: "Remove 10m limit (2)" }).click();
  await expect(title(page)).toHaveText("2 destinations fit");
  await expect(page).toHaveURL(/\?explore=SFO~BOS&chain=hyatt$/);
});

test("the months go by the arrow keys, and Escape goes back to what opened them", async ({ page, isMobile }) => {
  test.skip(isMobile, "for a keyboard");
  await open(page, "?explore=SFO&month=1");
  await chip(page, "January").click();
  await menu(page).getByRole("button", { name: "January" }).focus();
  for (const key of ["ArrowDown", "ArrowRight", "ArrowUp", "Enter"]) await page.keyboard.press(key);
  await expect(menu(page).getByRole("button", { name: "February" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(chip(page, "February")).toBeFocused();
});

test("without flight times, alliances and weather it offers and claims none of them", async ({ page }) => {
  await open(page, "?explore=SFO&most=60&alliance=skyteam&month=4&dry", { free: true, bare: true });
  await expect(title(page)).toHaveText("4 nonstop destinations");
  await expect(page.getByRole("note").filter({ hasText: "Not filtered by airline alliance, flight time, or weather." })).toBeVisible();
  await expect(page.getByRole("region", { name: "Pinpoints Pro" })).toHaveCount(0);
  await expect(page.getByText("Meteostat")).toHaveCount(0);
  await offers(page, []);
});

test("everything to press on a phone is at least 44 pixels high", async ({ page, isMobile }) => {
  test.skip(!isMobile, "for a phone");
  await open(page, "?explore=SFO~BOS&month=4");
  await filter(page, "Typical weather");
  await expect(menu(page).getByRole("button", { name: "April" })).toBeVisible();
  const each = async () => { for (const button of await page.locator("dialog button, .filters, .origins button, .card button:not(.grab), .whole, .last").filter({ visible: true }).all()) expect((await button.boundingBox())!.height, (await button.textContent()) ?? "").toBeGreaterThanOrEqual(44); };
  await each();
  await page.keyboard.press("Escape");
  await filters(page).click();
  await each();
  await page.keyboard.press("Escape");
  await rows(page).first().click();
  await each();
  await page.keyboard.press("Escape");
  await each();
});

test("Pro that ends or begins is seen on coming back, with the filters as they were, and another account starts afresh", async ({ page }) => {
  let answer: object | null = { signedIn: true, access: true, owner: "a" };
  let asked = 0;
  await page.route("**/api/account", (route) => { asked++; return answer ? route.fulfill({ json: answer }) : route.abort(); });
  const back = () => page.evaluate(() => { window.dispatchEvent(new Event("blur")); window.dispatchEvent(new Event("focus")); });
  const offer = page.getByRole("link", { name: /Unlock all/ });
  await open(page, "?explore=SFO&most=360", { site: PAID });
  await expect(rows(page)).toHaveCount(4);
  answer = { ...answer, access: false };
  await back();
  await expect(rows(page)).toHaveCount(3);
  await expect(offer).toBeVisible();
  await expect(page).toHaveURL(/\?explore=SFO&most=360$/);
  // Nothing is sold to someone who may have it.
  const before = answer;
  answer = null;
  await back();
  await expect(page.getByText("We couldn't check whether you have Pro.", { exact: false })).toBeVisible();
  await expect(offer).toHaveCount(0);
  answer = { ...before, access: true };
  await back();
  await expect(rows(page)).toHaveCount(4);
  // A filter asks nothing.
  const so = asked;
  await filter(page, "Flight time", /hour|h /);
  await page.keyboard.press("Escape");
  expect(asked).toBe(so);
  answer = { signedIn: true, access: true, owner: "b" };
  await back();
  await expect(page).toHaveURL(/\?explore$/);
});

test("Pro ends to the second when nobody answers, keeps the filters, and sells nothing until that is known", async ({ page }) => {
  const end = Date.UTC(2027, 0, 5, 12) / 1000;
  let answer: object | null = { signedIn: true, access: true, owner: "a", until: null, bundledUntil: end };
  let waits = Promise.resolve();
  await page.route("**/api/account", async (route) => { const now = answer; await waits; await (now ? route.fulfill({ json: now }) : route.abort()); });
  await page.clock.install({ time: new Date((end - 120) * 1000) });
  await page.clock.pauseAt(new Date((end - 100) * 1000));
  await open(page, "?explore=SFO&most=360", { site: PAID });
  await page.clock.runFor(250);
  await expect(rows(page)).toHaveCount(4);
  answer = null;
  let go = () => {};
  waits = new Promise((done) => (go = done));
  await page.clock.fastForward(98_750);
  await expect(rows(page)).toHaveCount(4);
  await page.clock.fastForward(1000);
  await expect(rows(page)).toHaveCount(3);
  const offer = page.locator(".preview a");
  await expect(page.getByText("Checking whether you have Pro…")).toBeVisible();
  await expect(offer).toHaveCount(0);
  go();
  await expect(page.getByText("We couldn't check whether you have Pro.", { exact: false })).toBeVisible();
  await expect(offer).toHaveCount(0);
  answer = { signedIn: true, access: false, owner: "a" };
  await page.evaluate(() => { window.dispatchEvent(new Event("blur")); window.dispatchEvent(new Event("focus")); });
  await expect(offer).toBeVisible();
  await expect(rows(page)).toHaveCount(3);
  await expect(page).toHaveURL(/\?explore=SFO&most=360$/);
});

test("coming back with a press on the offer, or with the focus on it, loses neither", async ({ page }) => {
  await page.route("**/api/account", async (route) => { await new Promise((done) => setTimeout(done, 300)); await route.fulfill({ json: { signedIn: true, access: false, owner: "a" } }); });
  await open(page, "?explore=SFO&most=360", { site: PAID });
  const offer = page.getByRole("link", { name: /Unlock all/ });
  await offer.focus();
  await page.evaluate(() => { window.dispatchEvent(new Event("blur")); window.dispatchEvent(new Event("focus")); });
  await expect(page.getByRole("link", { name: "Checking whether you have Pro…" })).toBeFocused();
  await expect(offer).toBeFocused();
  // The window comes to the front between the press and its end.
  await page.evaluate(() => window.addEventListener("mousedown", () => { window.dispatchEvent(new Event("blur")); window.dispatchEvent(new Event("focus")); }, { once: true }));
  await offer.click();
  await expect(page).toHaveURL(/\/account\?explore=SFO&most=360$/);
  // And from there back to the same.
  await page.unroute("**/api/account");
  await page.route("**/api/account", (route) => route.fulfill({ json: { signedIn: true, providers: ["google"], identities: [{ provider: "google", email: null }], access: true, free: true, subscriptions: [], trialUsed: false, canSubscribe: false } }));
  await page.reload();
  await expect(page.getByRole("link", { name: "Open Pinpoints" })).toHaveAttribute("href", "/?explore=SFO&most=360");
  // Only Explore's address counts for more than the one kept on the way to paying.
  await page.evaluate(() => sessionStorage.setItem("pinpoints-place", "/?in=maui-us-hi"));
  for (const [at, to] of [["?explore=SFO", "/?explore=SFO"], ["?utm_source=x", "/?in=maui-us-hi"]]) {
    await page.goto(`${PAID}/account${at}`);
    await expect(page.getByRole("link", { name: "Open Pinpoints" })).toHaveAttribute("href", to!);
  }
});

test("turning back from paying, by any way, finds the preview as it was left", async ({ page, isMobile }) => {
  await page.route("**/api/billing/refresh", (route) => route.fulfill({ json: { access: false, pending: false } }));
  const account = { signedIn: true, owner: "a", providers: ["google"], identities: [{ provider: "google", email: null }], access: false, free: false, freeMap: true, subscriptions: [], trialUsed: true, canSubscribe: true };
  await page.route("**/api/account", (route) => route.fulfill({ json: account }));
  await page.route("**/api/billing/prices", (route) => route.fulfill({ json: { currency: "usd", monthly: 100, yearly: 1000, taxIncluded: false } }));
  // No room for the whole list, so that it is scrolled.
  await page.setViewportSize(isMobile ? { width: 375, height: 620 } : { width: 1100, height: 560 });
  await open(page, "?explore=SFO&most=360", { site: PAID, free: true });
  const offer = page.getByRole("link", { name: /Unlock all/ });
  const list = page.locator(".panel .list");
  const down = () => list.evaluate((e) => e.scrollTop);
  if (isMobile) await page.getByRole("button", { name: "Show more of the list" }).press("Enter");
  await list.evaluate((e) => e.scrollTo(0, e.scrollHeight));
  await offer.focus();
  const at = await down();
  expect(at).toBeGreaterThan(20);
  const left = async () => { await offer.press("Enter"); await expect(page).toHaveURL(/\/account\?explore=SFO&most=360$/); };
  const same = async () => {
    await expect(page).toHaveURL(/\/\?explore=SFO&most=360$/);
    await expect(offer).toBeFocused();
    await expect.poll(down).toBe(at);
    if (isMobile) await expect(page.getByRole("button", { name: "Show the map" })).toBeVisible();
  };
  const told = page.getByText("You haven't been charged.");
  await left();
  await page.goBack();
  await same();
  await left();
  await page.getByRole("link", { name: "Back to your search" }).click();
  await same();
  await expect(told).toHaveCount(0);
  // Forward, and Back once more.
  await left();
  await page.goBack();
  await same();
  await page.goForward();
  await expect(page).toHaveURL(/\/account/);
  await page.goBack();
  await same();
  // From the payment page, which leads to the account page's own address.
  await left();
  await page.evaluate(() => sessionStorage.setItem("pinpoints-place", "/?explore=SFO&most=360"));
  await page.goto(`${PAID}/account?subscribe=cancelled`);
  await expect(offer).toBeFocused();
  await seen(told);
  // Something else was asked since.
  await page.getByRole("button", { name: /Return to Free Atlas/ }).click();
  await expect(title(page)).toHaveText("4 nonstop destinations");
  await page.goBack();
  await expect(title(page)).toHaveText("Showing 3 of 4 matches");
  await expect(told).toHaveCount(0);
});

test("on a tall phone the offer stays in sight, and covers neither what it says nor a row with the focus", async ({ page, isMobile }) => {
  test.skip(!isMobile, "only a phone's list has it over the rows");
  await page.route("**/api/account", (route) => route.fulfill({ json: { signedIn: true, owner: "a", access: false, freeMap: true, subscriptions: [], canSubscribe: true } }));
  for (const height of [844, 740]) {
    await page.setViewportSize({ width: 390, height });
    await page.addInitScript(() => sessionStorage.setItem("pinpoints-left", JSON.stringify({ at: "?explore=SFO&most=360", top: 0, sheet: "half", last: "", uncharged: true })));
    await open(page, "?explore=SFO&most=360", { site: PAID, free: true });
    const offer = page.getByRole("link", { name: /Unlock all/ });
    await expect(offer).toBeFocused();
    if (height > 800) await seen(page.getByText("You haven't been charged."));
    await rows(page).first().focus();
    for (let i = 0; i < 2; i++) await page.keyboard.press("Tab");
    await expect(rows(page).nth(2)).toBeFocused();
    await seen(rows(page).nth(2));
    if (height > 800) await seen(offer);
  }
});

test("the way back to a search is only for who came from it", async ({ page }) => {
  await page.route("**/api/account", (route) => route.fulfill({ json: { signedIn: false, providers: ["google"], open: true } }));
  await page.route("**/api/billing/prices", (route) => route.fulfill({ status: 403, json: {} }));
  const back = page.getByRole("link", { name: "Back to your search" });
  await page.goto(`${PAID}/account?explore=SFO`);
  await expect(page.getByRole("link", { name: /Google/ }).first()).toBeVisible();
  await expect(back).toHaveCount(0);
  await page.evaluate(() => sessionStorage.setItem("pinpoints-left", JSON.stringify({ at: "?explore=SFO", top: 0, sheet: "half", last: "" })));
  await page.reload();
  await expect(back).toHaveAttribute("href", "/?explore=SFO");
});

test("when Pro can't be checked it can be asked again, and nothing is sold until it is known", async ({ page }) => {
  let answer: object | null = null;
  let waits = Promise.resolve();
  await page.route("**/api/account", async (route) => { await waits; await (answer ? route.fulfill({ json: answer }) : route.abort()); });
  await open(page, "?explore=SFO&most=360", { site: PAID, free: true });
  const pro = page.getByRole("region", { name: "Pinpoints Pro" });
  const again = pro.getByRole("button", { name: "Check access again" });
  await expect(pro.getByText("We couldn't check whether you have Pro.")).toBeVisible();
  await expect(pro).toContainText("Keeps SFO. Removes the 6h limit.");
  await again.press("Enter");
  await expect(again).toBeFocused();
  await expect(pro.getByRole("link")).toHaveCount(0);
  answer = { signedIn: true, access: false, owner: "a" };
  let go = () => {};
  waits = new Promise((done) => (go = done));
  await again.click();
  await expect(pro.getByRole("button", { name: "Checking…" })).toBeFocused();
  await expect(pro.getByRole("link")).toHaveCount(0);
  go();
  await expect(pro.getByRole("link", { name: "Unlock all 4 matches with Pro" })).toBeVisible();
  await expect(title(page)).toBeFocused();
  await rows(page).first().click();
  await expect(page.locator(".card").getByRole("button", { name: /3 examples/ })).toBeVisible();
});

test("a press on the offer goes nowhere once something else is on show", async ({ page }) => {
  let answered = Promise.resolve();
  await page.route("**/api/account", async (route) => { await answered; await route.fulfill({ json: { signedIn: true, access: false, owner: "a" } }); });
  await open(page, "?explore=SFO&most=360", { site: PAID });
  await expect(page.getByRole("link", { name: /Unlock all/ })).toBeVisible();
  let say = () => {};
  answered = new Promise((done) => { say = done; });
  await page.evaluate(() => { window.dispatchEvent(new Event("blur")); window.dispatchEvent(new Event("focus")); });
  const press = page.waitForRequest("**/api/account");
  // It is disabled, and a press still counts.
  await page.getByRole("link", { name: "Checking whether you have Pro…" }).click({ force: true });
  await press;
  await page.getByRole("button", { name: "Return to Free Atlas" }).click();
  const told = page.waitForResponse("**/api/account");
  say();
  await told;
  await page.waitForTimeout(200);
  await expect(page).toHaveURL(/\/\?explore=SFO$/);
});

test("the list doesn't wait for the files that only filters need, and the filters join it", async ({ page }) => {
  await open(page, "?explore=SFO");
  const come = { times: () => {}, weather: () => {} };
  let late = { times: Promise.resolve(), weather: Promise.resolve() };
  const hold = () => { late = { times: new Promise((done) => { come.times = done; }), weather: new Promise((done) => { come.weather = done; }) }; };
  await page.route(/filters\.json/, async (route) => { await late.times; await route.fallback(); });
  await page.route(/climate\.json/, async (route) => { await late.weather; await route.fallback(); });
  hold();
  await page.reload();
  await expect(rows(page)).toHaveCount(4);
  await offers(page, []);
  await rows(page).first().focus();
  // Neither waits for the other.
  come.times();
  await expect(rows(page).first()).toContainText(/\dh|\dm/);
  await expect(rows(page).first()).toBeFocused();
  await offers(page, ["Flight time"]);
  await rows(page).first().focus();
  const weather = page.waitForResponse(/climate-x/);
  come.weather();
  await weather;
  await expect(rows(page).first()).toBeFocused();
  await offers(page, ["Flight time", "Typical weather"]);
  // One that is asked for waits, or the list would show what doesn't fit.
  hold();
  await page.goto(`${SITE}/?explore=SFO&most=60`);
  await expect(page.getByText("Loading flights…")).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  come.times();
  await expect(title(page)).toHaveText(/fit|match/);
  // And an open place doesn't say that a time is unknown before it can be.
  hold();
  await page.goto(`${SITE}/?explore=SFO&to=DEN`);
  await expect(page.locator(".card")).toContainText("Loading flight time…");
  come.times();
  await expect(page.locator(".card .carriers")).toContainText(/\dh \d+m · ≈/);
  await expect(page.locator(".card")).not.toContainText("unknown");
});

test("trying again for a filter keeps the list and the focus", async ({ page }) => {
  let down = true, asked = 0;
  await open(page, "?explore=SFO");
  await page.route(/filters\.json/, (route) => { asked++; return down ? route.abort() : route.fallback(); });
  await page.goto(`${SITE}/?explore=SFO&most=360`);
  const again = page.locator(".list").getByRole("button", { name: /^Try/ });
  await expect(rows(page)).toHaveCount(4);
  asked = 0;
  await again.click();
  await expect.poll(() => asked).toBe(1);
  await expect(again).toBeFocused();
  await expect(rows(page)).toHaveCount(4);
  down = false;
  await again.click();
  await expect(again).toHaveCount(0);
  await expect(title(page)).toBeFocused();
});

test("the way back to the list says how many it has, also on a narrow phone", async ({ page, isMobile }) => {
  // This one has the heart too.
  await open(page, "?explore=SFO", { site: PAID });
  await expect(page.getByRole("main")).toHaveCount(1);
  await rows(page).first().click();
  const back = page.getByRole("button", { name: "Back to 4 results, San Francisco" });
  await expect(back).toBeVisible();
  // It is the only one.
  await expect(page.locator(".card").getByRole("button", { name: "Close" })).toHaveCount(0);
  if (isMobile) await page.setViewportSize({ width: 320, height: 568 });
  await page.locator(".round-row .at").evaluate((at) => { at.textContent = "100 of 134"; });
  // None of the buttons beside it is pushed out of the card.
  const card = (await page.locator(".card").boundingBox())!, next = (await page.getByRole("button", { name: "Next place" }).boundingBox())!;
  expect(next.x + next.width).toBeLessThanOrEqual(card.x + card.width);
  expect((await back.boundingBox())!.width).toBeGreaterThanOrEqual(44);
  await back.click();
  await expect(page.locator(".card")).toHaveCount(0);
  await expect(rows(page).first()).toBeFocused();
});

/** The open part of the map, beside what stands on it. */
const mapRoom = (page: Page) => page.evaluate(() => { const { clientWidth, clientHeight } = document.querySelector(".map")!; const at = getComputedStyle(document.querySelector(".shell")!); const px = (name: string) => parseFloat(at.getPropertyValue(name)); return [clientWidth - px("--cover-l") - px("--cover-r"), clientHeight - px("--cover-b")]; });
const tags = (page: Page) => page.locator(".tag.main").allTextContents();
const SIZES = [["a tablet upright", 820, 1180, 800, 500], ["a tablet on its side", 1024, 768, 640, 760], ["a phone", 390, 844, 380, 320], ["a desktop", 1440, 960, 1000, 950]] as const;
for (const [what, width, height, wide, tall] of SIZES) {
  test(`on ${what} a place leaves the map room for its route, and the way back is to the same row`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, "?explore=SFO&chain=marriott~hyatt&most=360", { from: metro });
    await rows(page).filter({ hasText: "New York" }).click();
    await expect(page.locator(".card h2")).toBeFocused();
    const room = await mapRoom(page);
    expect(room[0]).toBeGreaterThan(wide);
    expect(room[1]).toBeGreaterThan(tall);
    // Each airport has its own airlines and hotels. Side by side only on the tablet held upright.
    const airports = page.locator(".airports > section");
    await expect(airports).toHaveCount(2);
    await expect(airports.nth(0)).toContainText(/Newark.*EWR.*United.*within 40 miles/);
    await expect(airports.nth(1)).toContainText(/JFK.*Delta.*within 40 miles/);
    const [one, two] = [(await airports.nth(0).boundingBox())!, (await airports.nth(1).boundingBox())!];
    expect(one.y === two.y).toBe(width === 820);
    // The map has both ends by name, in its open part, and nothing else as loud.
    await expect.poll(() => tags(page)).toEqual(expect.arrayContaining(["SFO", "New York"]));
    expect(await tags(page)).toHaveLength(2);
    const panel = (await page.locator(narrow(page) ? ".card" : ".dock").boundingBox())!;
    for (const tag of await page.locator(".tag.main").all()) {
      const box = (await tag.boundingBox())!;
      if (narrow(page)) expect(box.y + box.height).toBeLessThanOrEqual(panel.y);
      else expect(box.x).toBeGreaterThanOrEqual(panel.x + panel.width);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    await page.keyboard.press("Escape");
    await expect(rows(page).filter({ hasText: "New York" })).toBeFocused();
    await expect(page).toHaveURL(/\?explore=SFO&chain=marriott~hyatt&most=360$/);
    await expect(rows(page).filter({ hasText: "New York" })).toHaveAttribute("aria-current", "true");
    // The row with the focus marks its place on the map, which has its name already.
    await expect.poll(async () => (await tags(page)).sort()).toEqual(["New York", "SFO"]);
  });
}

for (const [width, height] of [[1440, 960], [1024, 768], [820, 1180], [390, 844]] as const) test(`a place on the far side of the world has both its ends on the map at ${width} by ${height}`, async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width, height });
  // The site's own small data, in which Tokyo has two airports.
  for (const [from, names, airports] of [["SFO", ["SFO", "Tokyo"], 2], ["SFO~JFK", ["JFK", "SFO", "Tokyo"], 2], ["SFO~LAX", ["LAX", "SFO", "Singapore"], 1]] as const) {
    await page.goto(`${SITE}/?explore=${from}`);
    await rows(page).filter({ hasText: names.at(-1)! }).click();
    await expect(page.locator(".airports > section")).toHaveCount(airports);
    await expect.poll(async () => (await tags(page)).sort()).toEqual(names);
    // Nothing that stands on the map covers a name.
    const boxes = (at: Locator) => at.evaluateAll((all) => all.map((e) => { const { left, top, right, bottom } = e.getBoundingClientRect(); return { left, top, right, bottom }; }));
    for (const name of await boxes(page.locator(".tag.main"))) for (const other of await boxes(page.locator(".maplibregl-ctrl-attrib, .whole").filter({ visible: true })))
      expect(name.right <= other.left || name.left >= other.right || name.bottom <= other.top || name.top >= other.bottom).toBe(true);
  }
});

test("a low phone shows rows after a place shuts, with the place marked in them", async ({ page, isMobile }) => {
  test.skip(!isMobile, "for a phone");
  await page.setViewportSize({ width: 375, height: 667 });
  await open(page, "?explore=SFO~BOS&most=360");
  await rows(page).filter({ hasText: "Denver" }).click();
  await expect(page.locator(".card h2")).toBeFocused();
  await page.keyboard.press("Escape");
  const row = rows(page).filter({ hasText: "Denver" });
  await expect(row).toBeFocused();
  await expect(row).toHaveAttribute("aria-current", "true");
  await expect(page.locator(".last")).toHaveCount(0);
  expect((await page.locator(".panel .list").boundingBox())!.height).toBeGreaterThan(60);
  // With one city there is room for it, also in Safari on an iPhone with its bars.
  await page.setViewportSize({ width: 390, height: 664 });
  await open(page, "?explore=SFO&most=360");
  await rows(page).filter({ hasText: "Denver" }).click();
  await expect(page.locator(".card h2")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(".last")).toContainText("Denver");
  expect((await page.locator(".panel .list").boundingBox())!.height).toBeGreaterThan(60);
});

for (const [width, height] of [[820, 1180], [390, 844], [1440, 960]] as const) test(`Back from an airport's hotels or flights leads to the button that was pressed at ${width} by ${height}`, async ({ page, isMobile }) => {
  // With a phone's three pixels to a point this is the biggest map of them all, and it ran out of time in Safari's engine on CI.
  test.skip(isMobile && width >= 1000, "no phone is that wide");
  test.slow();
  await page.setViewportSize({ width, height });
  await open(page, "?explore=SFO&chain=marriott~hyatt&most=360", { from: metro });
  await rows(page).filter({ hasText: "New York" }).click();
  const card = page.locator(".card");
  for (const name of [/Hyatt, hotels within 40 miles of JFK$/, /Hyatt, hotels within 40 miles of EWR$/, /^View flights/]) {
    const button = card.getByRole("button", { name });
    await button.focus();
    await page.keyboard.press("Enter");
    const gone = async () => { await expect(page).not.toHaveURL(/explore/); await expect(button).toHaveCount(0); };
    await gone();
    // Forward and Back once more do the same.
    for (let again = 0; again < 2; again++) {
      if (again) { await page.goForward(); await gone(); }
      await page.goBack();
      await expect(page).toHaveURL(/\?explore=SFO&chain=marriott~hyatt&most=360&to=/);
      await expect(button).toBeFocused();
      const [box, room] = [(await button.boundingBox())!, (await card.locator(".in").boundingBox())!];
      expect(box.y).toBeGreaterThanOrEqual(room.y - 1);
      expect(box.y + box.height).toBeLessThanOrEqual(room.y + room.height + 1);
    }
  }
  // Also before what it leads to has come.
  const flights = card.getByRole("button", { name: /^View flights/ });
  await flights.evaluate((button: HTMLElement) => { button.click(); history.back(); });
  await expect(page).toHaveURL(/to=/);
  await expect(flights).toBeFocused();
  // And nothing of that is left for the way back to the list, or from the list to the card again.
  await page.keyboard.press("Escape");
  await expect(rows(page).filter({ hasText: "New York" })).toBeFocused();
  await page.goBack();
  await expect(card.locator("h2")).toBeFocused();
});

for (const tablet of [false, true]) test(`the flights to a city have each airport's own hotels, and their list and card stay with that airport${tablet ? ", on a tablet too" : ""}`, async ({ page, isMobile }) => {
  test.slow();
  // Held upright it has a phone's sheet, and on its side the one panel.
  if (tablet) await page.setViewportSize(isMobile ? { width: 820, height: 1180 } : { width: 1024, height: 768 });
  await page.route(/\/data\/[\da-f]+\/[^/]+\.json/, (route) => { const body = metroHotels.get(route.request().url().split("/").at(-1)!); return body ? route.fulfill({ contentType: "application/json", body }) : route.fulfill({ status: 404 }); });
  await open(page, "?explore=SFO&chain=marriott~hyatt&most=360", { from: metro });
  await rows(page).filter({ hasText: "New York" }).click();
  await page.getByRole("button", { name: /^View flights/ }).click();
  await expect(page).toHaveURL(/\?fly=SFO~NYC&near=marriott~hyatt$/);
  const card = page.locator(".card");
  const newark = card.getByRole("region", { name: "Hotels near Newark, EWR" });
  await expect(card.getByRole("region", { name: /^Hotels near .*, JFK$/ })).toBeVisible();
  await expect(newark).toContainText(/match Marriott or Hyatt/);
  const number = async (name: RegExp) => Number(/\d+/.exec((await newark.getByRole("button", { name }).textContent())!)![0]);
  const [hyatts, all] = [await number(/Hyatt, hotels within 40 miles of EWR$/), await number(/^All \d+ hotels? within 40 miles of EWR$/)];
  // A taller sheet is as tall on the way back.
  if (isMobile) await page.locator(".card .grab").press("Enter");
  const button = newark.getByRole("button", { name: /Hyatt, hotels/ });
  await button.scrollIntoViewIfNeeded();
  const top = await card.locator(".in").evaluate((e) => e.scrollTop);
  await button.click();
  const title = page.locator(".title h1");
  await expect(title).toHaveText(`${hyatts} ${hyatts === 1 ? "hotel" : "hotels"} near EWR`);
  await expect(title).toBeFocused();
  await expect(page.locator(".title p")).toHaveText("Within 40 miles of Newark");
  const far = (await page.locator(".list .far").allTextContents()).map((text) => parseFloat(text.replace("about ", "")));
  expect(far).toHaveLength(hyatts);
  expect(far).toEqual([...far].sort((a, b) => a - b));
  await page.locator(".list [data-hotel]").first().click();
  await expect(card.locator(".who")).toContainText(/ mi from EWR$/);
  await expect(card.getByRole("link", { name: "Directions" })).toHaveAttribute("href", /maps\/dir\/\?api=1&destination=/);
  await card.getByRole("button", { name: /^Other hotels near EWR/ }).click();
  await expect(page.locator(".list [data-hotel]").first()).toBeFocused();
  // Its own way back is the browser's, also after a hotel was open.
  await page.getByRole("button", { name: "Back to Flights" }).click();
  await expect(button).toBeFocused();
  if (isMobile) await expect(page.locator(".card .grab")).toHaveAttribute("aria-expanded", "true");
  expect(Math.abs((await card.locator(".in").evaluate((e) => e.scrollTop)) - top)).toBeLessThan(20);
  await page.goForward();
  await expect(title).toBeFocused();
  await page.goBack();
  await newark.getByRole("button", { name: /^All/ }).click();
  await expect(title).toHaveText(`${all} ${all === 1 ? "hotel" : "hotels"} near EWR`);
  await page.goBack();
  await expect(newark.getByRole("button", { name: /^All/ })).toBeFocused();
  await page.getByRole("button", { name: "Back to Explore" }).click();
  await expect(card.getByRole("button", { name: /^View flights/ })).toBeFocused();
});

test("the flights on a route say how long they are in the air", async ({ page }) => {
  await open(page, "?fly=SFO~DEN");
  await expect(page.locator(".card .leg").first()).toContainText(/\d(h|m) in the air · Last seen/);
  await open(page, "?fly=SFO~DEN", { bare: true });
  await expect(page.locator(".card .leg").first()).toContainText("Last seen");
  await expect(page.locator(".card")).not.toContainText("in the air");
});

test("All routes shows the rest and goes back, and from the list it lets go of the place", async ({ page }) => {
  await open(page, "?explore=SFO&to=DEN");
  const all = page.getByRole("button", { name: "All routes" });
  await expect(all).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => tags(page)).toEqual(expect.arrayContaining(["SFO", "Denver"]));
  await all.click();
  await expect(all).toHaveAttribute("aria-pressed", "true");
  // It stays so from one place to the next.
  await page.getByRole("button", { name: "Next place" }).click();
  await expect(page.locator(".card h2")).not.toHaveText("Denver");
  await expect(all).toHaveAttribute("aria-pressed", "true");
  await all.click();
  await expect(all).toHaveAttribute("aria-pressed", "false");
  const name = await page.locator(".card h2").textContent();
  await page.keyboard.press("Escape");
  const selected = page.locator(".row.last");
  if (narrow(page)) await expect(selected).toContainText(`${name}`);
  else await expect(selected).toHaveCount(0);
  await expect.poll(() => tags(page)).toContain(name);
  await all.click();
  await expect(all).toHaveCount(0);
  await expect(selected).toHaveCount(0);
  await expect(rows(page).filter({ hasText: name! })).toBeFocused();
  await expect(rows(page).filter({ hasText: name! })).not.toHaveAttribute("aria-current");
});

test("a window that changes its size keeps the place, the filters and the focus", async ({ page }) => {
  await open(page, "?explore=SFO&chain=marriott~hyatt&most=360");
  await rows(page).filter({ hasText: "Denver" }).click();
  for (const [width, height] of [[820, 1180], [1024, 768], [390, 844], [1194, 834], [700, 1000], [1440, 960]] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.locator(".card h2")).toHaveText("Denver");
    await expect(page.locator(".card h2")).toBeFocused();
    await expect.poll(() => tags(page), `${width}`).toEqual(expect.arrayContaining(["SFO", "Denver"]));
    await expect(page).toHaveURL(/\?explore=SFO&chain=marriott~hyatt&most=360&to=DEN$/);
  }
  await page.keyboard.press("Escape");
  await expect(title(page)).toHaveText("3 destinations fit");
  await expect(rows(page).filter({ hasText: "Denver" })).toBeFocused();
});

test("turning a tablet with a menu open keeps the menu in its place, and the focus has somewhere to go", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await open(page, "?explore=SFO");
  await chip(page, "Any flight time").click();
  await page.setViewportSize({ width: 820, height: 1180 });
  const sheet = async () => { const box = await menu(page).boundingBox(); return box && [Math.round(box.y + box.height), Math.round(box.x + box.width / 2)]; };
  await expect.poll(sheet).toEqual([1180, 410]);
  await page.keyboard.press("Escape");
  await expect(filters(page)).toBeFocused();
  await filters(page).click();
  await menu(page).getByRole("button", { name: "Flight time" }).click();
  await page.setViewportSize({ width: 1180, height: 820 });
  // It hangs from its button again, and no longer stands on the bottom.
  const hung = async () => { const [box, button] = [await menu(page).boundingBox(), await chip(page, "Any flight time").boundingBox()]; return !!box && !!button && Math.abs(box.x - button.x) < 2 && box.y + box.height < 820; };
  await expect.poll(hung).toBe(true);
  await page.keyboard.press("Escape");
  await expect(chip(page, "Any flight time")).toBeFocused();
});

test("a filter that takes the chosen place away lets go of it, and the browser's Back leads to its row", async ({ page }) => {
  await open(page, "?explore=SFO");
  await rows(page).filter({ hasText: "Honolulu" }).click();
  await expect(page.locator(".card h2")).toHaveText("Honolulu");
  await page.goBack();
  const row = rows(page).filter({ hasText: "Honolulu" });
  await expect(row).toBeFocused();
  await expect(row).toHaveAttribute("aria-current", "true");
  await filter(page, "Flight time");
  await menu(page).getByRole("radio", { name: "3h or less" }).click();
  await expect(row).toHaveCount(0);
  await menu(page).getByRole("radio", { name: /^Any/ }).click();
  await page.keyboard.press("Escape");
  await expect(row).toHaveCount(1);
  await expect(row).not.toHaveAttribute("aria-current");
});

test("on a phone one button leads to every filter, and each back to the others", async ({ page, isMobile }) => {
  test.skip(!isMobile, "for a phone");
  await open(page, "?explore=SFO&chain=marriott~hyatt&most=360");
  await expect(page.getByRole("group", { name: "Filters" })).toHaveCount(0);
  await expect(filters(page)).toHaveText("Filters · 2");
  await expect(page.locator(".title p")).toHaveText("6h or less · Marriott or Hyatt");
  await filters(page).click();
  await expect(menu(page).getByRole("button", { name: "Flight time" })).toContainText("6h or less");
  await menu(page).getByRole("button", { name: "Flight time" }).click();
  await menu(page).getByRole("radio", { name: "3h or less" }).click();
  await menu(page).getByRole("button", { name: "All filters" }).click();
  await expect(menu(page).getByRole("button", { name: "Flight time" })).toBeFocused();
  await expect(menu(page).getByRole("button", { name: "Flight time" })).toContainText("3h or less");
  await menu(page).getByRole("button", { name: "Clear all" }).click();
  await expect(menu(page).getByRole("button", { name: "Flight time" })).toContainText("Any");
  await done(page);
  await expect(filters(page)).toHaveText("Filters");
  await expect(filters(page)).toBeFocused();
  await expect(page).toHaveURL(/\?explore=SFO$/);
});

test("flights that never come are given up, and trying again keeps the filters", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-28T12:00:00Z") });
  const held: (() => Promise<void>)[] = [];
  let hold = true;
  await open(page, "?explore", {});
  await page.route(/\/routes\.json/, async (route) => {
    if (!hold) return route.fallback();
    await new Promise<void>((done) => held.push(async () => { await route.fulfill({ json: { nonsense: true } }).catch(() => {}); done(); }));
  });
  await page.goto(`${SITE}/?explore=SFO&chain=hyatt&most=360`);
  await expect(page.getByText("Loading flights…")).toBeVisible();
  await page.clock.fastForward(19_000);
  await expect(page.getByText("Loading flights…")).toBeVisible();
  await page.clock.fastForward(2000);
  const again = page.getByRole("button", { name: "Try again" });
  await expect(page.getByText("We couldn't load the flights.")).toBeVisible();
  hold = false;
  await again.click();
  await expect(title(page)).toHaveText("2 destinations fit");
  await expect(page).toHaveURL(/\?explore=SFO&chain=hyatt&most=360$/);
  // The old answers come after all, and change nothing.
  for (const late of held) await late();
  await page.waitForTimeout(200);
  await expect(title(page)).toHaveText("2 destinations fit");
});

test("what is small on a phone takes a finger from around it", async ({ page, isMobile }) => {
  test.skip(!isMobile, "only for fingers");
  await open(page, "?explore=SFO&chain=hyatt");
  await expect(rows(page).first()).toBeVisible();
  /** How high the part is that a tap in its middle column reaches. */
  const high = (at: Locator) => at.evaluate((e) => {
    const { left, top, width, height } = e.getBoundingClientRect();
    const own = (y: number) => e.contains(document.elementFromPoint(left + width / 2, y));
    let [from, to] = [top + height / 2, top + height / 2];
    while (own(from - 1)) from--;
    while (own(to + 1)) to++;
    return to - from + 1;
  });
  expect(await high(page.getByRole("button", { name: "Show more of the list" }))).toBeGreaterThanOrEqual(43);
  expect(await high(page.getByRole("button", { name: "Pinpoints, start again" }))).toBeGreaterThanOrEqual(43);
  // And the button beside the title stays its own.
  await filters(page).click();
  await expect(menu(page)).toBeVisible();
  // Right under the handle.
  await open(page, "?in=tuscany-it~maui-us-hi");
  const places = page.getByRole("group", { name: "Your places" }).getByRole("button");
  await expect(places).toHaveCount(4);
  for (const button of await places.all()) expect(await high(button)).toBeGreaterThanOrEqual(43);
});

test("a tap on the sheet's handle only moves the sheet", async ({ page, isMobile }) => {
  test.skip(!isMobile, "only for fingers");
  for (const at of ["?in=tuscany-it", "?explore=SFO"]) {
    await open(page, at);
    await expect(page.locator(".panel .title h1")).toHaveText(/^\d+ /);
    const address = page.url();
    const { x, y, width, height } = (await page.locator(".grab").boundingBox())!;
    await page.touchscreen.tap(x + width / 2, y + height / 2);
    await expect(page.getByRole("button", { name: "Show the map" })).toBeVisible();
    await page.waitForTimeout(400);
    expect(page.url()).toBe(address);
    const up = (await page.locator(".grab").boundingBox())!;
    await page.touchscreen.tap(up.x + up.width / 2, up.y + up.height / 2);
    await expect(page.getByRole("button", { name: "Show more of the list" })).toBeVisible();
  }
});

test("what has the focus stays in sight when the window takes another shape", async ({ page, isMobile }) => {
  test.skip(isMobile, "a window that is resized");
  await page.route(/\/data\/[\da-f]+\/[^/]+\.json/, (route) => { const body = metroHotels.get(route.request().url().split("/").at(-1)!); return body ? route.fulfill({ contentType: "application/json", body }) : route.fulfill({ status: 404 }); });
  await page.setViewportSize({ width: 820, height: 1180 });
  await open(page, "?fly=SFO~NYC&near=marriott~hyatt", { from: metro });
  const button = page.locator(".card .ends button").last();
  await button.focus();
  for (const [width, height] of [[1024, 600], [680, 820], [820, 1180], [680, 560]] as const) {
    await page.setViewportSize({ width, height });
    await expect(button).toBeFocused();
    await expect(button).toBeInViewport({ ratio: 0.95 });
    await seen(button);
  }
});

test("the ring around the airlines' button leaves the lines above and below it to be read", async ({ page }) => {
  await open(page, "?explore=SFO~BOS&to=DEN");
  await page.getByRole("button", { name: "Show airlines to DEN" }).focus();
  await page.keyboard.press("Enter");
  const button = page.getByRole("button", { name: "Hide airlines to DEN" });
  await expect(button).toBeFocused();
  const gaps = await button.evaluate((e) => {
    const words = (of: Element) => { const range = document.createRange(); range.selectNodeContents(of); return range.getBoundingClientRect(); };
    const [own, ring] = [e.getBoundingClientRect(), getComputedStyle(e, "::after")];
    const out = parseFloat(ring.outlineWidth) + parseFloat(ring.outlineOffset);
    const box = e.closest("section")!;
    return { high: own.height, own: getComputedStyle(e).outlineStyle + getComputedStyle(e).boxShadow, shown: ring.outlineStyle, above: own.top + parseFloat(ring.top) - out - words(box.querySelector("h3 span")!).bottom, below: words(box.querySelector(".carriers .sub")!).top - (own.bottom - parseFloat(ring.bottom) + out) };
  });
  expect(gaps.high).toBeGreaterThanOrEqual(44);
  expect(gaps.own).toBe("nonenone");
  expect(gaps.shown).toBe("solid");
  expect(gaps.above).toBeGreaterThanOrEqual(0);
  expect(gaps.below).toBeGreaterThanOrEqual(0);
});
