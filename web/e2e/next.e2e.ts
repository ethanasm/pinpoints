// The new look, which is off in every site that is deployed (tools/site/next.ts). What it does differently, in the build that has it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

/** The same look, paid. */
const PAID = `http://localhost:${Number(process.env.E2E_PORT ?? 5180) + 3}`;
const SITE = `http://localhost:${Number(process.env.E2E_PORT ?? 5180) + 2}`;
test.beforeEach(({ page }) => page.route(/openfreemap/, (route) => route.abort()));

const line = (page: Page) => page.evaluate(() => { const { outlineColor, outlineStyle, boxShadow } = getComputedStyle(document.activeElement!); return { outlineColor, outlineStyle, boxShadow }; });

test("the site that people get has none of it", async ({ page }) => {
  test.skip(process.env.PINPOINTS_NEXT === "1", "every site has it then");
  const color = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--deep").trim());
  await page.goto("/");
  expect(await color()).toBe("#0b3f45");
  await page.goto(SITE);
  expect(await color()).toBe("#08383e");
});

test("the icon in the tab and on a home screen is the new one", async ({ request }) => {
  const own = (file: string) => readFileSync(join(import.meta.dirname, "..", file));
  for (const name of ["favicon.svg", "apple-touch-icon.png"]) {
    expect((await (await request.get(`${SITE}/${name}`)).body()).equals(own(`next/${name}`)), name).toBe(true);
    if (process.env.PINPOINTS_NEXT !== "1") expect((await (await request.get(`/${name}`)).body()).equals(own(`public/${name}`)), name).toBe(true);
  }
});

test("the line around what the keyboard is on stands out from the panel, also over the night of Flights", async ({ page, isMobile }) => {
  test.skip(isMobile, "for a keyboard");
  for (const [scheme, dark] of [["light", "rgb(8, 56, 62)"], ["dark", "rgb(245, 243, 236)"]] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(`${SITE}/?fly=SFO`);
    const tab = page.locator(".panel .tabs button").first();
    await expect(tab).toBeVisible();
    await page.locator(".panel .home").focus();
    // Safari's Tab passes by buttons unless it is told not to, so the focus is given by hand after a key.
    await page.keyboard.press("Shift");
    await tab.focus();
    const seen = await line(page);
    expect(seen.outlineStyle).toBe("solid");
    expect(seen.outlineColor).toBe(dark);
    expect(seen.boxShadow).toContain("rgb(255, 107, 74)");
    // One that is picked is as dark as the line, which is outside it, on the panel.
    await page.goto(`${SITE}/?in=tuscany-it&chain=marriott&brand=marriott/Autograph+Collection`);
    for (const row of [".chips:not(.small)", ".chips.small"]) {
      await page.locator(".panel .home").focus();
      await page.keyboard.press("Shift");
      await page.locator(`${row} [aria-pressed=true]`).first().focus();
      const picked = await line(page);
      expect(picked.outlineStyle, row).toBe("solid");
      expect(picked.outlineColor, row).toBe(dark);
      expect(picked.boxShadow, row).toContain("rgb(255, 107, 74)");
    }
  }
});

test("on a phone the train's player stands on the sheet, clear of the buttons and the credits", async ({ page, isMobile }) => {
  test.skip(!isMobile, "for a phone");
  await page.goto(`${SITE}/?rail=amtrak&line=california-zephyr`);
  const ride = page.getByRole("group", { name: "The trip on the map" });
  await expect(ride).toBeVisible();
  const box = async (of: string) => (await page.locator(of).first().boundingBox())!;
  await expect(async () => {
    const [player, sheet, tools] = [(await ride.boundingBox())!, await box(".panel"), await box(".tools")];
    const gap = sheet.y - (player.y + player.height);
    expect(gap).toBeGreaterThanOrEqual(4);
    expect(gap).toBeLessThanOrEqual(12);
    expect(tools.y + tools.height).toBeLessThanOrEqual(player.y);
  }).toPass();
});

test("several hotels in one pin are dark on a dark map", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(`${SITE}/?in=tuscany-it`);
  const pin = page.locator(".pin.many .dot").first();
  await expect(pin).toBeVisible();
  expect(await pin.evaluate((e) => getComputedStyle(e).backgroundImage)).toContain("rgb(12, 33, 38)");
  expect(await pin.evaluate((e) => getComputedStyle(e).color)).toBe("rgb(242, 246, 246)");
});

test("a phone's search is dark in the dark once it has the whole screen", async ({ page, isMobile }) => {
  test.skip(!isMobile, "for a phone");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(SITE);
  const field = page.locator(".find .box");
  const ground = () => field.evaluate((e) => getComputedStyle(e).backgroundColor);
  // The page's first drawing makes way for the real one right after it loads, and what is gone has no color.
  await expect.poll(ground).toBe("rgb(255, 255, 255)");
  await field.locator("input").click();
  await expect.poll(ground).toBe("rgb(20, 50, 58)");
});

test("on a low phone without a map, the player, the buttons and the note are clear of each other", async ({ page, isMobile }) => {
  test.skip(!isMobile, "for a phone");
  test.slow();
  // So that there is a Play button.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.route("**/api/account", (route) => route.fulfill({ json: { signedIn: false } }));
  const clear = () => expect(async () => {
    const boxes = await Promise.all([".ride", ".tools", ".trouble", ".mtop"].map(async (of) => ({ of, ...((await page.locator(of).first().boundingBox({ timeout: 500 }).catch(() => null)) ?? { x: 0, y: 0, width: 0, height: 0 }) })));
    for (const a of boxes) for (const b of boxes) if (a.of < b.of) expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, `${a.of} and ${b.of}`).toBe(true);
  }).toPass({ timeout: 8000 });
  // The paid site has a button more.
  for (const site of [SITE, PAID]) for (const [width, height] of [[320, 568], [320, 520], [375, 480], [320, 480]] as const) {
    // Turned on its side and back once it is open.
    await page.setViewportSize({ width: 568, height: width });
    await page.goto(`${site}/?rail=amtrak&line=california-zephyr`);
    await expect(page.locator(".ride")).toBeVisible();
    await expect(page.locator(".trouble")).toBeVisible();
    await clear();
    await page.setViewportSize({ width, height });
    await clear();
    // Each by a tap in its middle.
    await page.getByRole("button", { name: "Play the trip" }).tap();
    await page.getByRole("button", { name: "Pause the trip" }).tap();
    await page.locator(".ride input").tap();
    await expect(page.locator(".ride input")).not.toHaveValue("0");
    await page.locator(".trouble button").tap();
  }
});

test("the line around the player's slider has both colors", async ({ page }) => {
  for (const [scheme, outer] of [["light", "rgb(8, 56, 62)"], ["dark", "rgb(245, 243, 236)"]] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(`${SITE}/?rail=amtrak&line=california-zephyr`);
    const slider = page.locator(".ride input");
    await expect(slider).toBeVisible();
    await page.locator(".home").focus();
    await page.keyboard.press("Shift");
    await slider.focus();
    const seen = await line(page);
    expect(seen.outlineColor).toBe(outer);
    expect(seen.boxShadow).toContain("rgb(255, 107, 74)");
  }
});

test("a flight route keeps its trains shut until they are asked for, and counts its hotels by program", async ({ page }) => {
  await page.goto(`${SITE}/?fly=SFO~ORD`);
  const card = page.locator(".card");
  const trains = card.locator("summary");
  const zephyr = card.getByRole("button", { name: /^California Zephyr/ });
  await expect(trains).toContainText(/Trains from San Francisco to Chicago.*California Zephyr/);
  await expect(zephyr).toBeHidden();
  await trains.focus();
  await page.keyboard.press("Enter");
  await expect(zephyr).toBeVisible();
  await page.goto(`${SITE}/?fly=SFO~SJD&chain=hyatt`);
  const near = card.getByRole("region", { name: /^Hotels near .*, SJD$/ });
  await expect(near).toContainText(/\d+ match Hyatt/);
  await expect(near.getByRole("button", { name: /^All [\d,]+ hotels within 40 miles of SJD$/ })).toBeVisible();
  await expect(near.getByRole("button", { name: /^\d+ Hyatt, hotels within 40 miles of SJD$/ })).toBeVisible();
});
