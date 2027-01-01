// The pages of plain text, the About panel and the menus: what every side shares.
import { expect, test, type Page } from "@playwright/test";
import * as next from "../../shared/look.next.ts";
import * as now from "../../shared/look.ts";

/** PINPOINTS_NEXT=1 runs every test on the new look too. */
const { DARK, NIGHT } = process.env.PINPOINTS_NEXT === "1" ? next : now;
const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;

test.beforeEach(({ page }) => page.route(/openfreemap/, (route) => route.abort()));

const color = (page: Page, of: string, what: "backgroundColor" | "color") => page.locator(of).evaluate((e, what) => getComputedStyle(e)[what], what);

for (const [path, title] of [["/support", "Support"], ["/privacy", "Privacy policy"], ["/404.html", "Page not found"]] as const) {
  test.describe(`${path} without JavaScript`, () => {
    test.use({ javaScriptEnabled: false });
    test("can be read to its end, in light and dark, and leads home", async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      expect(await color(page, "body", "backgroundColor")).toBe("rgb(255, 255, 255)");
      await page.emulateMedia({ colorScheme: "dark" });
      expect(await color(page, "body", "backgroundColor")).toBe(rgb(DARK.panel));
      expect(await color(page, "h1", "color")).toBe(rgb(DARK.ink));
      const last = page.locator("footer a").last();
      if (path !== "/404.html") await expect(last).not.toBeInViewport();
      await last.scrollIntoViewIfNeeded();
      await expect(last).toBeInViewport();
      await expect(page.locator("header").getByRole("link", { name: "Pinpoints" })).toHaveAttribute("href", "/");
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    });
  });
}

test("the start screen shows who it isn't, the credits and the privacy policy", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Not affiliated with, or endorsed by, any hotel company")).toBeInViewport();
  await expect(page.getByRole("link", { name: "Privacy policy" })).toBeInViewport();
  const button = page.getByRole("button", { name: "About and credits" });
  await expect(button).toBeInViewport();
  await button.click();
  const about = page.getByRole("dialog", { name: "About Pinpoints" });
  // Its way out stays in reach at the end of a long text.
  await about.getByRole("link", { name: "licenses and credits" }).scrollIntoViewIfNeeded();
  await about.getByRole("button", { name: "Close" }).click();
  await expect(about).toHaveCount(0);
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", NIGHT.ground);
});

test("a menu hangs from its button, or comes up from the bottom of a phone, and gives the focus back", async ({ page }) => {
  await page.goto("/?in=tuscany-it&chain=marriott");
  const button = page.locator('.chips [aria-haspopup="dialog"]').first();
  await button.click();
  const menu = page.getByRole("dialog", { name: "Brands" });
  await expect(menu).toBeVisible();
  const [box, from, { width, height }] = [(await menu.boundingBox())!, (await button.boundingBox())!, page.viewportSize()!];
  if (width < 480) expect([box.x, box.width, Math.round(box.y + box.height)]).toEqual([0, width, height]);
  else {
    expect(Math.abs(box.x - from.x)).toBeLessThan(2);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
  }
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(button).toBeFocused();
});
