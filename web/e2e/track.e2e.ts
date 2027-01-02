// "Track prices in Vacation Price Tracker", which only a site built with PINPOINTS_TRACK=1 has.
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { packCommittedFlights } from "../../tools/site/flights.ts";

const PORT = Number(process.env.E2E_PORT ?? 5180);
const SITE = `http://localhost:${PORT + 4}`;
const atlas = (name: string) => packCommittedFlights(join(import.meta.dirname, "atlas", name))!.files;
const [one, metro] = [atlas("one"), atlas("metro")];
const NAME = "Track prices in Vacation Price Tracker";
const HOME = "https://pinpoints.ethanasm.me/";

test.beforeEach(async ({ page }) => {
  await page.route(/openfreemap/, (route) => route.abort());
  await page.route("https://vacation-price-tracker.ethanasm.me/**", (route) => route.fulfill({ contentType: "text/html", body: "<h1>Theirs</h1>" }));
});

async function open(page: Page, at: string, files = one): Promise<void> {
  await page.route(/\/data\/flights-\w+\/(\w+\.json)/, (route) => route.fulfill({ contentType: "application/json", body: files.get(route.request().url().split("/").at(-1)!)! }));
  await page.goto(`${SITE}/${at}`);
}
const sent = (href: string) => Object.fromEntries(new URL(href).searchParams);

test("a flight leads there with what was asked, and the browser's Back to the same flight", async ({ page }) => {
  await open(page, "?explore=SFO&airline=UAL&month=4&to=DEN");
  const link = page.locator(".card").getByRole("link", { name: NAME });
  await link.press("Enter");
  await expect(page.getByRole("heading", { name: "Theirs" })).toBeVisible();
  expect(sent(page.url())).toEqual({ from: "pinpoints", type: "roundtrip", origin: "SFO", dest: "DEN", airline: "UA", nonstop: "1", month: "04", return_to: `${HOME}?explore=SFO&airline=UAL&month=4&to=DEN` });
  await page.goBack();
  await expect(page.locator(".card h2")).toHaveText("Denver");
  // What they lead back to is the same page.
  await page.goto(`${SITE}/?explore=SFO&airline=UAL&month=4&to=DEN`);
  await expect(page.locator(".card h2")).toHaveText("Denver");
});

test("for two people one departure is picked, and closing it stays on the place", async ({ page }) => {
  await open(page, "?explore=SFO~BOS&to=DEN");
  const button = page.locator(".card").getByRole("button", { name: NAME });
  await button.press("Enter");
  const menu = page.getByRole("dialog", { name: "Which departure would you like to track?" });
  const choices = menu.getByRole("link");
  await expect(choices).toHaveText([/SFO → DEN.*San Francisco to Denver/, /BOS → DEN.*Boston to Denver/]);
  for (const choice of await choices.all()) expect((await choice.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(button).toBeFocused();
  await expect(page.locator(".card h2")).toHaveText("Denver");
  await button.click();
  await choices.nth(1).click();
  await expect(page.getByRole("heading", { name: "Theirs" })).toBeVisible();
  expect(sent(page.url())).toMatchObject({ origin: "BOS", dest: "DEN", return_to: `${HOME}?explore=SFO~BOS&to=DEN` });
});

test("a city with two airports asks which flight", async ({ page }) => {
  await open(page, "?fly=SFO~NYC&near=marriott~hyatt", metro);
  await page.locator(".card").getByRole("button", { name: NAME }).click();
  const choices = page.getByRole("dialog", { name: "Which flight would you like to track?" }).getByRole("link");
  await expect(choices).toHaveText([/SFO → EWR/, /SFO → JFK/]);
  expect(sent((await choices.first().getAttribute("href"))!)).toMatchObject({ origin: "SFO", dest: "EWR", return_to: `${HOME}?fly=SFO~NYC&near=marriott~hyatt` });
});

test("without a nonstop flight there is nothing to track, and trains have none", async ({ page }) => {
  await open(page, "?fly=BOS~HNL");
  await expect(page.locator(".card h2")).toBeVisible();
  await expect(page.getByText(NAME)).toHaveCount(0);
  await page.goto(`${SITE}/?train=paris-fr~lyon-fr`);
  await expect(page.locator(".card h2")).toBeVisible();
  await expect(page.getByText(NAME)).toHaveCount(0);
});

test("Back and Forward close the question", async ({ page }) => {
  await open(page, "?fly=SFO~NYC", metro);
  const button = page.locator(".card").getByRole("button", { name: NAME });
  await page.getByRole("button", { name: "Swap direction" }).click();
  await expect(page).toHaveURL(/\?fly=NYC~SFO/);
  await button.click();
  await expect(page.getByRole("dialog", { name: /would you like to track/ })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\?fly=SFO~NYC/);
  await expect(page.getByRole("dialog", { name: /would you like to track/ })).toHaveCount(0);
  await page.goForward();
  await expect(page).toHaveURL(/\?fly=NYC~SFO/);
  await expect(button).toBeVisible();
  await expect(page.getByRole("dialog", { name: /would you like to track/ })).toHaveCount(0);
});

test("a site built without it says nothing of it", async ({ page }) => {
  const scripts: string[] = [];
  page.on("response", async (response) => { if (/\.js$/.test(response.url())) scripts.push(await response.text().catch(() => "")); });
  await page.route(/\/data\/flights-\w+\/(\w+\.json)/, (route) => route.fulfill({ contentType: "application/json", body: one.get(route.request().url().split("/").at(-1)!)! }));
  await page.goto(`http://localhost:${PORT + 2}/?explore=SFO&to=DEN`);
  await expect(page.locator(".card h2")).toHaveText("Denver");
  await expect(page.getByText(NAME)).toHaveCount(0);
  expect(scripts.length).toBeGreaterThan(3);
  expect(scripts.some((text) => /trips\/new|ABM ABU/.test(text))).toBe(false);
});

const saved = (page: Page) => page.getByLabel("What to look for").getByRole("button", { name: "Saved" });

for (const [name, code] of [["Boston", "BOS"], ["San Francisco", "SFO"]] as const) test(`Saved tracks only ${code} and returns to its flight with its hotel programs`, async ({ page }) => {
  await page.clock.setFixedTime("2026-12-28T12:00:00Z");
  await open(page, "?explore=SFO~BOS&chain=marriott~hyatt&to=DEN");
  const hearts = page.locator(".card .flights .heart");
  await hearts.first().click();
  await hearts.nth(1).click();
  await saved(page).click();
  await page.reload();
  const row = page.locator(".kept li").filter({ hasText: name });
  const link = row.getByRole("link", { name: `${NAME} for ${name} to Denver`, exact: true });
  await expect(link).toBeVisible();
  await link.press("Enter");
  await expect(page.getByRole("heading", { name: "Theirs" })).toBeVisible();
  const query = sent(page.url());
  expect(query).toEqual({ from: "pinpoints", type: "roundtrip", origin: code, dest: "DEN", nonstop: "1", return_to: `${HOME}?fly=${code}~DEN&near=marriott~hyatt` });
  await page.goto(`${SITE}/${new URL(query.return_to!).search}`);
  await page.reload();
  await expect(page.locator(".card .heart")).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(new RegExp(`fly=${code}~DEN&near=marriott~hyatt$`));
  await saved(page).click();
  await expect(page.locator(".kept li")).toHaveCount(2);
});

test("a saved city offers only nonstop airports and returns focus on Escape", async ({ page }) => {
  await page.clock.setFixedTime("2026-12-28T12:00:00Z");
  await open(page, "?fly=SFO~NYC&near=marriott~hyatt", metro);
  await page.locator(".card .heart").click();
  await saved(page).click();
  await page.reload();
  const row = page.locator(".kept li");
  const button = row.getByRole("button", { name: `${NAME} for San Francisco to New York`, exact: true });
  await expect(button).toBeVisible();
  expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await button.press("Enter");
  const menu = page.getByRole("dialog", { name: "Which flight would you like to track?" });
  const choices = menu.getByRole("link");
  await expect(choices).toHaveText([/SFO → EWR/, /SFO → JFK/]);
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  await page.keyboard.press("Enter");
  await choices.nth(1).press("Enter");
  await expect(page.getByRole("heading", { name: "Theirs" })).toBeVisible();
  expect(sent(page.url())).toMatchObject({ origin: "SFO", dest: "JFK", return_to: `${HOME}?fly=SFO~NYC&near=marriott~hyatt` });
});

test("Saved excludes trains, hotels, airports, missing and connecting flights and removed rows", async ({ page }) => {
  await page.clock.setFixedTime("2026-12-28T12:00:00Z");
  await page.addInitScript(() => {
    ["?train=paris-fr~lyon-fr", "?hotel=marriott:flrwh", "?fly=SFO", "?fly=QQQ~DEN", "?fly=BOS~HNL", "?fly=SFO~DEN&airline=UAL"].forEach((at, when) => {
      localStorage.setItem(`saved:${at}`, JSON.stringify([{ at, name: at, when, spot: [43.77, 11.25] }]));
    });
  });
  await open(page, "?saved");
  await expect(page.locator(".kept li")).toHaveCount(6);
  await expect(page.locator(".kept")).toContainText("No regular nonstop");
  const link = page.getByRole("link", { name: NAME });
  await expect(link).toBeVisible();
  expect(sent((await link.getAttribute("href"))!)).toMatchObject({ airline: "UA", return_to: `${HOME}?fly=SFO~DEN&airline=UAL` });
  await expect(page.getByText(NAME)).toHaveCount(1);
  await page.locator(".kept li").filter({ hasText: "UAL" }).locator(".heart").click();
  await expect(page.getByText(NAME)).toHaveCount(0);
  await page.goto(`http://localhost:${PORT + 3}/?saved`);
  await expect(page.locator(".kept")).toContainText("Flight · 1 airline nonstop");
  await expect(page.getByText(NAME)).toHaveCount(0);
});

test("Saved stops offering tracking when an open tab's flight data ages out", async ({ page }) => {
  await page.clock.setFixedTime("2026-12-28T12:00:00Z");
  await open(page, "?fly=BOS~DEN");
  await page.locator(".card .heart").click();
  await saved(page).click();
  await expect(page.getByRole("link", { name: NAME })).toBeVisible();
  await page.clock.setFixedTime("2027-03-01T12:00:00Z");
  await page.getByRole("button", { name: /^Routes/ }).click();
  await expect(page.getByText(/too old to go by/)).toBeVisible();
  await expect(page.getByText(NAME)).toHaveCount(0);
});
