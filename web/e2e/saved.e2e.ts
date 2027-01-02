// Saved on the website, which the live site has (tools/site/next.ts).
import { expect, test, type Page } from "@playwright/test";

const SITE = `http://localhost:${Number(process.env.E2E_PORT ?? 5180) + 3}`;
/** The new look without Saved. */
const NEXT = `http://localhost:${Number(process.env.E2E_PORT ?? 5180) + 2}`;
test.use({ locale: "en-US" });
test.beforeEach(async ({ page }) => {
  await page.route(/openfreemap/, (route) => route.abort());
  await page.clock.setFixedTime("2026-12-28T12:00:00Z");
});
const rows = (page: Page) => page.locator(".kept li");
const tab = (page: Page) => page.getByLabel("What to look for").getByRole("button", { name: "Saved" });
const keys = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("saved")));

for (const [name, site] of [["the site without the switch", ""], ["the new look by itself", NEXT]] as const) test(`${name} has no Saved, and keeps nothing`, async ({ page }) => {
  await page.goto(`${site}/?saved`);
  await expect(page.getByRole("heading", { name: "Where are you headed?" })).toBeVisible();
  await page.goto(`${site}/?fly=SFO~LHR`);
  await expect(page.locator(".card h2")).toBeVisible();
  await expect(page.locator(".heart")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Saved" })).toHaveCount(0);
  expect(await keys(page)).toEqual([]);
});

test("a place, a hotel, a flight and a train are all in the list the next time, and each opens again", async ({ page }) => {
  // A minute apart, as the list is newest first.
  const later = (minute: number) => page.clock.setFixedTime(`2026-12-28T12:0${minute}:00Z`);
  await page.goto(`${SITE}/?in=tuscany-it`);
  await page.getByRole("button", { name: "Save Tuscany" }).click();
  await expect(page.getByRole("button", { name: "Remove Tuscany from Saved" })).toHaveAttribute("aria-pressed", "true");
  await later(1);
  await page.goto(`${SITE}/?in=tuscany-it&hotel=marriott:flrwh`);
  await page.getByRole("button", { name: "Save W Florence" }).click();
  await later(2);
  await page.goto(`${SITE}/?fly=SFO~LHR`);
  await page.locator(".card .heart").click();
  await later(3);
  await page.goto(`${SITE}/?train=paris-fr~barcelona-es`);
  await page.locator(".card .heart").click();
  await tab(page).click();
  await expect(page).toHaveURL(/\?saved$/);
  await page.reload();
  await expect(page.locator(".title")).toContainText("Saved on this device");
  await expect(rows(page)).toHaveCount(4);
  await expect(rows(page).nth(0)).toContainText("Paris to Barcelona");
  await expect(rows(page).nth(1)).toContainText(/Flight · \d+ airlines? nonstop/);
  await expect(rows(page).nth(2)).toContainText("Hotel · W Hotels, Marriott Bonvoy");
  await expect(rows(page).nth(3)).toContainText(/Place · Italy · \d+ hotels/);
  await rows(page).nth(2).locator(".row").click();
  await expect(page.locator(".card h2")).toHaveText("W Florence");
  await expect(page.locator(".card h2")).toBeFocused();
  await page.goBack();
  await expect(rows(page)).toHaveCount(4);
  await rows(page).nth(1).locator(".row").click();
  await expect(page).toHaveURL(/\?fly=SFO~LHR$/);
  await expect(page.locator(".card .heart")).toHaveAttribute("aria-pressed", "true");
});

test("what was opened from Saved has a way back to it, and what is opened after that doesn't", async ({ page }) => {
  await page.goto(`${SITE}/?in=tuscany-it`);
  await page.getByRole("button", { name: "Save Tuscany" }).click();
  await page.goto(`${SITE}/?fly=SFO~LHR`);
  const back = page.getByRole("button", { name: "Back to Saved" });
  await expect(page.locator(".card h2")).toBeVisible();
  await expect(back).toHaveCount(0);
  await page.locator(".card .heart").click();
  await tab(page).click();
  // A route, on its card.
  await rows(page).filter({ hasText: "Flight" }).locator(".row").click();
  await expect(page.locator(".card").getByRole("button", { name: "Back to Saved" })).toBeVisible();
  await back.click();
  await expect(page).toHaveURL(/\?saved$/);
  await expect(rows(page).filter({ hasText: "Flight" }).locator(".row")).toBeFocused();
  // A place, over its list. It stays after a reload, and goes when a hotel is opened.
  await rows(page).filter({ hasText: "Tuscany" }).locator(".row").click();
  await expect(back).toBeVisible();
  await page.reload();
  await expect(back).toBeVisible();
  await page.locator(".list .row").first().click();
  await expect(page.locator(".card h2")).toBeVisible();
  await expect(back).toHaveCount(0);
});

test("the way back to Saved stays on another day of the same trains, and two taps are one step", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("saved:?train=paris-fr~barcelona-es", JSON.stringify([{ at: "?train=paris-fr~barcelona-es", name: "Paris to Barcelona", note: "", when: 1 }])));
  await page.goto(`${SITE}/?in=tuscany-it`);
  await tab(page).click();
  await rows(page).first().locator(".row").click();
  const back = page.getByRole("button", { name: "Back to Saved" });
  await expect(back).toBeVisible();
  await page.getByRole("group", { name: "Day" }).getByRole("button", { name: "Saturday" }).click();
  await expect(page).toHaveURL(/day=sat/);
  await expect(back).toBeVisible();
  await back.evaluate((button: HTMLElement) => { button.click(); button.click(); });
  await expect(page).toHaveURL(/\?saved$/);
  await page.waitForTimeout(300);
  await expect(page).toHaveURL(/\?saved$/);
});

test("a hotel saved from an airport's hotels opens there again, with the same programs and a way back", async ({ page }) => {
  const near = "near:FLR,43.81,11.205,64.4";
  await page.goto(`${SITE}/?in=${near}&chain=marriott&hotel=marriott:flrwh`);
  await page.getByRole("button", { name: "Save W Florence" }).click();
  await page.goto(`${SITE}/?saved`);
  await expect(rows(page)).toContainText("near FLR");
  await rows(page).locator(".row").click();
  await expect(page.locator(".card h2")).toHaveText("W Florence");
  const view = new URL(page.url()).searchParams;
  expect([view.get("in"), view.get("chain"), view.get("hotel")]).toEqual([near, "marriott", "marriott:flrwh"]);
  await expect(page.locator(".card .heart")).toHaveAttribute("aria-pressed", "true");
  await page.goBack();
  await expect(page).toHaveURL(/\?saved$/);
  // Closed, it is in sight in the list, which was hidden and couldn't follow. So is another one that was gone to from there.
  await rows(page).locator(".row").click();
  const other = page.locator(".card").getByRole("button", { name: /^Other hotels near FLR/ });
  await other.click();
  const open = page.locator('.list [data-hotel="marriott:flrwh"]');
  await expect(open).toBeFocused();
  await expect(open).toBeInViewport({ ratio: 0.9 });
  const last = page.locator(".list [data-hotel]").last();
  await page.locator(".list [data-hotel]").first().click();
  await page.getByRole("button", { name: "Previous hotel" }).click();
  await other.click();
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport({ ratio: 0.9 });
});

test("two trains and the two ways of one are saved apart, and one goes without the others", async ({ page }) => {
  await page.goto(`${SITE}/?rail=amtrak&line=california-zephyr`);
  const heart = page.locator(".heart");
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("group", { name: "Direction" }).getByRole("button", { pressed: false }).click();
  await expect(heart).toHaveAttribute("aria-pressed", "false");
  await heart.click();
  await page.goto(`${SITE}/?train=paris-fr~barcelona-es`);
  await page.locator(".card .heart").click();
  await page.goto(`${SITE}/?saved`);
  await expect(rows(page)).toHaveCount(3);
  const zephyr = rows(page).filter({ hasText: "California Zephyr" });
  await expect(zephyr).toHaveCount(2);
  const ways = await zephyr.locator(".sub").allTextContents();
  expect(new Set(ways).size).toBe(2);
  for (const way of ways) expect(way).toMatch(/Amtrak, to /);
  await zephyr.nth(0).getByRole("button", { name: /^Remove/ }).click();
  await page.reload();
  await expect(rows(page)).toHaveCount(2);
  await expect(zephyr).toHaveCount(1);
});

test("what was saved and can't be read is never shown as nothing saved", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("saved:?fly=SFO~LHR", JSON.stringify([{ at: "?fly=SFO~LHR", name: "San Francisco to London", note: "", when: 1 }]));
    const real = Storage.prototype.getItem;
    (window as unknown as { fixed: boolean }).fixed = false;
    Storage.prototype.getItem = function (key) { if (key.startsWith("saved:") && !(window as unknown as { fixed: boolean }).fixed) throw new DOMException("no", "SecurityError"); return real.call(this, key); };
  });
  await page.goto(`${SITE}/?saved`);
  await expect(page.getByRole("alert")).toContainText("We couldn't read what you saved.");
  await expect(page.getByRole("heading", { name: "Keep what you find" })).toHaveCount(0);
  await page.evaluate(() => { (window as unknown as { fixed: boolean }).fixed = true; });
  await page.getByRole("alert").getByRole("button", { name: "Try again" }).click();
  await expect(rows(page)).toContainText("San Francisco to London");
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("one that is damaged says which it was, and is gone when asked", async ({ page }) => {
  await page.goto(`${SITE}/?saved`);
  await page.evaluate(() => {
    localStorage.setItem("saved:?fly=SFO~LHR", JSON.stringify([{ at: "?fly=SFO~LHR", name: "San Francisco to London", note: "", when: 1 }]));
    localStorage.setItem("saved:?hotel=gone:1", JSON.stringify([{ at: "?hotel=gone:1", name: "Hotel Lost", note: "", when: 1 }]));
  });
  await page.reload();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("One thing you saved can't be read any more: Hotel Lost.");
  await expect(rows(page)).toHaveCount(1);
  await alert.getByRole("button", { name: "Remove it from Saved" }).click();
  await expect(alert).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
  expect(await keys(page)).toEqual(["saved:?fly=SFO~LHR"]);
});

test("one taken off can be put back until the list is left, and only the kind asked for is listed", async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    for (const [i, [at, name]] of [["?fly=SFO~LHR", "San Francisco to London"], ["?fly=SFO", "San Francisco"]].entries()) localStorage.setItem(`saved:${at}`, JSON.stringify([{ at, name, note: "", when: i + 1 }]));
  });
  await page.goto(`${SITE}/?saved`);
  await page.getByRole("button", { name: "Routes (1)" }).click();
  await expect(rows(page)).toHaveCount(1);
  await rows(page).first().locator(".row").click();
  await expect(page.locator(".card h2")).toBeFocused();
  await page.goBack();
  await expect(page.getByRole("button", { name: "Routes (1)" })).toHaveAttribute("aria-pressed", "true");
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole("group", { name: "What to show" }).getByRole("button", { name: "Hotels" }).click();
  await expect(page.getByText("You haven't saved any hotels yet.")).toBeVisible();
  await page.getByRole("button", { name: "All (2)" }).click();
  await page.getByRole("button", { name: "Remove San Francisco to London from Saved" }).click();
  await expect(rows(page)).toHaveCount(2);
  expect(await keys(page)).toEqual(["saved:?fly=SFO"]);
  await page.getByRole("button", { name: "Save San Francisco to London" }).click();
  await expect(rows(page).nth(1)).toContainText("San Francisco to London");
  await page.getByRole("button", { name: "Remove San Francisco to London from Saved" }).click();
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
});

test("without anything saved it says how, and a browser that won't keep it says so", async ({ page }) => {
  await page.goto(`${SITE}/?saved`);
  await expect(page.getByRole("heading", { name: "Keep what you find" })).toBeVisible();
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }; });
  await page.goto(`${SITE}/?saved`);
  await expect(page.getByText("This browser isn't keeping anything for us.", { exact: true })).toBeVisible();
  await page.goto(`${SITE}/?fly=SFO~LHR`);
  await page.locator(".card .heart").click();
  await expect(page.getByRole("status").filter({ hasText: "couldn't be saved" })).toBeVisible();
  await expect(page.locator(".card .heart")).toHaveAttribute("aria-pressed", "false");
});

test("the list is there when the flights, the trains and the hotels aren't", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("saved:?fly=SFO~LHR", JSON.stringify([{ at: "?fly=SFO~LHR", name: "San Francisco to London", note: "Nonstop route", when: 1 }])));
  await page.route(/\/data\/.*\.json/, (route) => route.abort());
  await page.goto(`${SITE}/?saved`);
  await expect(rows(page)).toContainText("San Francisco to London");
  await expect(rows(page)).toContainText("Nonstop route");
  await expect(page.getByText("We couldn't load the flights", { exact: false })).toBeVisible();
});

test("a flight opens from Saved with the hotel programs it was saved with", async ({ page }) => {
  await page.goto(`${SITE}/?fly=SFO~SJD&near=marriott~hyatt`);
  const ends = page.locator(".card .ends");
  await expect(ends).toContainText("Marriott or Hyatt");
  const said = await ends.innerText();
  await page.locator(".card .heart").click();
  await page.goto(`${SITE}/?saved`);
  await rows(page).locator(".row").click();
  await expect(page).toHaveURL(/\?fly=SFO~SJD&near=marriott~hyatt$/);
  await expect(ends).toHaveText(said, { useInnerText: true });
  await expect(page.locator(".card .heart")).toHaveAttribute("aria-pressed", "true");
  expect(await keys(page)).toEqual(["saved:?fly=SFO~SJD"]);
  await page.reload();
  await expect(ends).toContainText("Marriott or Hyatt");
});

for (const from of ["SFO", "SFO~LAX"]) test(`so does one with a program saved on Explore's own card, from ${from}`, async ({ page }) => {
  await page.goto(`${SITE}/?explore=${from}&chain=marriott&to=SJD`);
  await page.locator(from === "SFO" ? ".card .heart" : ".card .flights .heart").first().click();
  await page.goto(`${SITE}/?saved`);
  await rows(page).locator(".row").click();
  await expect(page).toHaveURL(/\?fly=SFO~SJD&near=marriott$/);
});

/** More than fits on a screen. */
async function many(page: Page): Promise<void> {
  await page.evaluate(() => {
    const put = (at: string, name: string, when: number) => localStorage.setItem(`saved:${at}`, JSON.stringify([{ at, name, note: "", when, ...(at.startsWith("?hotel") && { spot: [43.77492, 11.25114] }) }]));
    put("?hotel=marriott:flrwh", "W Florence", 1);
    ["LHR", "CDG", "NRT", "HND", "JFK", "EWR", "ORD", "MDW", "DEN", "SEA", "LAX", "BOS", "IAD", "ATL", "MIA"].forEach((code, i) => put(`?fly=SFO~${code}`, `San Francisco to ${code}`, 10 + i));
  });
  await page.reload();
  await expect(rows(page)).toHaveCount(16);
}

/** What the flights say about them comes one at a time and makes rows higher, which takes seconds on a busy machine. */
const silent = (page: Page) => page.route(/\/data\/flights-/, () => {});

test("a window that changes leaves the list where someone scrolled to, away from what has the focus", async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await silent(page);
  await page.goto(`${SITE}/?saved`);
  await many(page);
  const first = rows(page).first().locator(".row");
  const list = page.locator(".panel .list");
  const there = () => list.evaluate((e) => e.scrollTop);
  await first.focus();
  // The first moment after that, a scroll is the browser's own.
  await page.waitForTimeout(400);
  await list.evaluate((e) => e.scrollTo(0, 250));
  await expect(first).not.toBeInViewport();
  const at = await there();
  // What a browser says when someone comes back from another window: what had the focus gets it again.
  await first.evaluate((e) => e.dispatchEvent(new FocusEvent("focusin", { bubbles: true })));
  const { width, height } = page.viewportSize()!;
  await page.setViewportSize({ width, height: height - 20 });
  await page.waitForTimeout(500);
  expect(await there()).toBe(at);
  if (!isMobile) return;
  // The sheet gets another height by a tap that leaves the focus alone, as in Safari.
  await page.locator(".grab").evaluate((e) => e.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })));
  await page.waitForTimeout(700);
  await expect(first).toBeFocused();
  expect(await there()).toBe(at);
});

test("a row at the edge of the list that has the focus stays in sight when the window gets lower", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await silent(page);
  await page.goto(`${SITE}/?saved`);
  await many(page);
  // As slow as a sheet is on a busy phone.
  await page.addStyleTag({ content: "* { transition-duration: 0.8s !important; }" });
  const { width, height } = page.viewportSize()!;
  const list = page.locator(".panel .list");
  for (const i of [5, 8, 11]) {
    const row = rows(page).nth(i).locator(".row");
    await row.focus();
    // Out of the list by a part of a pixel, as rows of uneven heights can be.
    await list.evaluate((e, n) => { const own = e.querySelectorAll(".kept .row")[n]!.getBoundingClientRect(); e.scrollTop += own.bottom - e.getBoundingClientRect().bottom - 0.4; }, i);
    await page.waitForTimeout(100);
    await page.setViewportSize({ width, height: height - 150 });
    await expect(row).toBeFocused();
    await expect(row).toBeInViewport({ ratio: 0.95 });
    await page.waitForTimeout(1200);
    await expect(row).toBeInViewport({ ratio: 0.95 });
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(1200);
  }
});

for (const way of ["the browser's Back", "its own way back"]) test(`${way} from something saved is where the list was, on the one that was opened`, async ({ page }) => {
  await page.goto(`${SITE}/?saved`);
  await many(page);
  const last = rows(page).last().locator(".row");
  const list = page.locator(".panel .list");
  const back = async () => {
    await expect(page.locator(".card h2")).toHaveText("W Florence");
    await (way.startsWith("the") ? page.goBack() : page.getByRole("button", { name: "Back to Saved" }).click());
  };
  await last.focus();
  const top = await list.evaluate((e) => e.scrollTop);
  expect(top).toBeGreaterThan(0);
  await page.keyboard.press("Enter");
  await back();
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport({ ratio: 1 });
  expect(Math.abs((await list.evaluate((e) => e.scrollTop)) - top)).toBeLessThan(60);
  // Taken off in another tab, there is the list's title instead.
  await page.keyboard.press("Enter");
  await expect(page.locator(".card h2")).toHaveText("W Florence");
  await page.evaluate(() => { localStorage.removeItem("saved:?hotel=marriott:flrwh"); window.dispatchEvent(new StorageEvent("storage", { key: null })); });
  await back();
  await expect(page.locator(".title h1")).toBeFocused();
});
