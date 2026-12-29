import { expect, test } from "@playwright/test";

test("the page loads, names the chains and stays out of search engines", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Pinpoints" })).toBeVisible();
  await expect(page.getByText("Marriott Bonvoy")).toBeVisible();
  await expect(page.getByText("Not affiliated")).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
});
