// The new look, which is off in every site that is deployed (tools/site/next.ts). What it does differently, in the build that has it.
import { expect, test, type Page } from "@playwright/test";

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
    await page.goto(`${SITE}/?in=tuscany-it&chain=marriott`);
    for (const chip of [page.locator(".chips:not(.small) [aria-pressed=true]").first(), page.locator(".chips.small button").first()]) {
      await chip.click();
      const again = page.locator(".chips [aria-pressed=true]").last();
      await page.keyboard.press("Shift");
      await again.focus();
      const picked = await line(page);
      expect(picked.outlineColor).toBe(dark);
      expect(picked.boxShadow).toContain("rgb(255, 107, 74)");
      await page.goto(`${SITE}/?in=tuscany-it&chain=marriott`);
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
  expect(await ground()).toBe("rgb(255, 255, 255)");
  await field.locator("input").click();
  await expect.poll(ground).toBe("rgb(20, 50, 58)");
});
