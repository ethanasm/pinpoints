import { expect, test, type Page } from "@playwright/test";

// The map's own server is never contacted: by default it fails, which is also what the page must
// survive. Tests that want a working map ask for one.
const TILES = "https://tiles.openfreemap.org/**";
const phone = (page: Page) => page.viewportSize()!.width < 760;

test.beforeEach(async ({ page }) => {
  await page.route(TILES, (route) => route.abort());
});

async function mapWorks(page: Page): Promise<void> {
  await page.route(TILES, (route) => {
    const url = route.request().url();
    if (url.endsWith("/styles/positron")) return route.fulfill({ json: { version: 8, sources: { t: { type: "geojson", data: { type: "FeatureCollection", features: [] } } }, layers: [{ id: "background", type: "background", paint: { "background-color": "#fff" } }, { id: "water", type: "fill", source: "t", paint: { "fill-color": "#000" } }] } });
    return route.abort();
  });
}

/** Opens the search the way each screen size does, and types. */
async function look(page: Page, text: string): Promise<void> {
  if (phone(page)) await page.getByRole("button", { name: /Search for a place|^Places:/ }).click();
  else await page.getByRole("combobox").click();
  await page.keyboard.type(text);
}

const list = (page: Page) => page.locator(".side .scroll").first();

test("the start screen asks where, and stays out of search engines", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Where are you headed?" })).toBeVisible();
  await expect(page.getByText("Not affiliated")).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
  await expect(page.locator(".tile")).toHaveCount(5);
  await page.getByRole("button", { name: /^Tuscany/ }).click();
  await expect(page.getByRole("heading", { name: /^36 hotels in Tuscany/ })).toBeVisible();
  await expect(page).toHaveTitle("Tuscany hotels · Pinpoints");
});

test("a place can be found with the keyboard alone", async ({ page }) => {
  await page.goto("/");
  await look(page, "ma");
  const options = page.getByRole("option");
  await expect(options.first()).toContainText("Maui");
  await expect(options.first()).toContainText("24 hotels");
  await expect(options.first()).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Control+A");
  await page.keyboard.type("hawaii");
  await expect(options).toHaveCount(3);
  await page.keyboard.press("ArrowDown");
  await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("combobox")).toHaveAttribute("aria-activedescendant", "place-1");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(options.nth(2)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(page.locator(".total h1")).toContainText("hotels in");
  await expect(page.getByRole("option")).toHaveCount(0);
});

test("a search that finds nothing says so, and Escape leaves", async ({ page }) => {
  await page.goto("/");
  await look(page, "zzzz");
  await expect(page.getByText("We couldn't find “zzzz”.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByText("We couldn't find")).toHaveCount(0);
});

test("places become tabs, and Back takes the last one away", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  await look(page, "cabo");
  await page.getByRole("option").first().click();
  const tabs = page.getByRole("group", { name: "Your places" });
  await expect(tabs.getByRole("button")).toHaveText(["Tuscany 36", "Los Cabos 33"]);
  await expect(tabs.getByRole("button", { name: "Los Cabos" })).toHaveAttribute("aria-pressed", "true");
  await tabs.getByRole("button", { name: "Tuscany" }).click();
  await expect(list(page).getByText("AC Hotel Firenze")).toBeVisible();
  await page.goBack();
  await expect(tabs).toHaveCount(0);
  await expect(list(page).getByText("AC Hotel Firenze")).toBeVisible();
});

test("the chain and brand menus filter, search and count", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  await page.getByRole("button", { name: "All chains" }).click();
  const menu = page.getByRole("dialog");
  await expect(menu.getByRole("checkbox", { name: /^Rosewood/ })).toContainText("1");
  await menu.getByRole("checkbox", { name: /^Hilton/ }).click();
  await menu.getByRole("button", { name: "Show 14 hotels" }).click();
  await expect(page.locator(".total h1")).toContainText("14 of 36 hotels");

  await page.getByRole("button", { name: "All brands" }).click();
  // Only brands of the ticked chain are offered.
  await expect(menu.getByRole("heading", { name: "Marriott Bonvoy" })).toHaveCount(0);
  await menu.getByRole("textbox").fill("curio");
  await expect(menu.getByRole("checkbox")).toHaveCount(1);
  await menu.getByRole("checkbox").click();
  await menu.getByRole("textbox").fill("nothing like it");
  await expect(menu.getByText("Nothing here called")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(page).toHaveURL(/chain=hilton&brand=hilton\/Curio/);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.locator(".total h1")).toContainText(/^36 hotels/);
});

test("filters that leave nothing offer a way out", async ({ page }) => {
  await page.goto("/?in=napa-valley~tuscany-it&chain=rosewood");
  await expect(page.getByText("No Rosewood hotels in Napa Valley.")).toBeVisible();
  await page.getByRole("button", { name: "See 1 in Tuscany" }).click();
  await expect(list(page).locator(".row")).toHaveCount(1);
  await page.getByRole("button", { name: /^Napa Valley/ }).click();
  await page.getByRole("button", { name: "Show all 15 hotels" }).click();
  await expect(page.locator(".total h1")).toContainText(/^15 hotels/);
});

test("a hotel opens with its address, links and last confirmed date, and its address reopens it", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  await list(page).getByRole("button", { name: "AC Hotel Firenze" }).click();
  const card = page.getByRole("region", { name: "AC Hotel Firenze" });
  await expect(card).toContainText("Florence, Tuscany, Italy");
  await expect(card).toContainText("Last confirmed");
  await expect(card.getByRole("link", { name: "Hotel website" })).toHaveAttribute("href", /marriott\.com/);
  await expect(card.getByRole("link", { name: "Directions" })).toHaveAttribute("href", /google\.com\/maps\/dir/);
  await page.reload();
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Close" }).click();
  await expect(card).toHaveCount(0);
  await expect(page).toHaveURL(/\?in=tuscany-it$/);
});

test("with the map's server down, the list and pins still work and the page says so", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  await expect(page.getByText("The map background isn't loading.")).toBeVisible();
  await expect(list(page).getByText("AC Hotel Firenze")).toBeVisible();
  await expect(page.locator(".pin").first()).toBeVisible();
  await mapWorks(page);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("The map background isn't loading.")).toHaveCount(0);
});

test("without WebGL the list still works", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto("/?in=tuscany-it");
  await expect(page.getByText("The map isn't loading.")).toBeVisible();
  await list(page).getByRole("button", { name: "AC Hotel Pisa" }).click();
  await expect(page.getByRole("region", { name: "AC Hotel Pisa" })).toBeVisible();
});

test("hovering a row marks its pin", async ({ page }) => {
  test.skip(phone(page), "phones have no hover");
  await page.goto("/?in=tuscany-it");
  await expect(page.locator(".pin").first()).toBeVisible();
  await list(page).getByRole("button", { name: "Chapter Chianti" }).hover();
  const lit = page.locator(".pin.lit");
  await expect(lit).toHaveCount(1);
  await expect(lit).toHaveAttribute("data-tip", "Chapter Chianti");
  await page.locator(".total").hover();
  await expect(lit).toHaveCount(0);
});

test("pins open hotels, small groups open as lists, and big ones zoom in", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  const pins = page.locator(".pin");
  await expect(pins.first()).toBeVisible();
  const count = async () => Math.max(...(await page.locator(".pin.many .dot").allTextContents()).map(Number));
  const biggest = await count();
  expect(biggest).toBeGreaterThan(8);
  await page.locator(".pin.many", { hasText: String(biggest) }).click();
  await expect.poll(count).toBeLessThan(biggest);
  const small = page.locator(".pin.many").filter({ hasText: /^[2-8]$/ }).first();
  await small.click();
  const card = page.getByRole("region", { name: "Hotels here" });
  await expect(card.getByRole("heading")).toHaveText(/^[2-8] hotels around here$/);
  await card.locator(".row").first().click();
  await page.getByRole("button", { name: /^All \d hotels here$/ }).click();
  await expect(card).toBeVisible();
});

test("a download that fails can be tried again", async ({ page }) => {
  let broken = true;
  await page.route("**/data/*/it.json", (route) => (broken ? route.abort() : route.continue()));
  await page.goto("/?in=tuscany-it");
  await expect(page.getByText("We couldn't load these hotels.")).toBeVisible();
  broken = false;
  // The map has a button like it, for its own trouble.
  await page.locator(".side").getByRole("button", { name: "Try again" }).click();
  await expect(list(page).getByText("AC Hotel Firenze")).toBeVisible();
});

test("a link to a place that is gone lands on the start screen and says why", async ({ page }) => {
  await page.goto("/?in=atlantis");
  await expect(page.getByText("That place isn't on the map any more.")).toBeVisible();
});

test("the credits the sources ask for are on the site", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "About and credits" }).click();
  const about = page.getByRole("dialog");
  for (const credit of ["OpenStreetMap contributors", "Overture Maps Foundation", "Foursquare Labs", "OpenFreeMap", "OpenMapTiles", "All The Places", "Land Information New Zealand"]) await expect(about.getByText(credit).first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(about).toHaveCount(0);
});

test("on a phone the list can cover the map, and nothing scrolls sideways", async ({ page }) => {
  test.skip(!phone(page), "wide screens show both");
  await page.goto("/?in=tuscany-it~los-cabos-mx-bcs");
  const side = page.locator(".side");
  const before = (await side.boundingBox())!.height;
  await page.getByRole("button", { name: "Full list" }).click();
  expect((await side.boundingBox())!.height).toBeGreaterThan(before + 200);
  await page.getByRole("button", { name: "Show map" }).click();
  await expect(page.locator(".map")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
