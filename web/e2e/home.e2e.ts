import { expect, test, type Page } from "@playwright/test";

// The map's own server is never contacted: by default it fails, which is also what the page must
// survive. Tests that want a working map ask for one.
const TILES = "https://tiles.openfreemap.org/**";
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const phone = (page: Page) => page.viewportSize()!.width < 760;

test.beforeEach(async ({ page }) => {
  await page.route(TILES, (route) => route.abort());
});

async function mapWorks(page: Page): Promise<void> {
  await page.route(TILES, (route) => {
    const url = route.request().url();
    if (url.endsWith("/styles/positron")) return route.fulfill({ json: { version: 8, sources: { t: { type: "raster", tileSize: 256, tiles: ["https://tiles.openfreemap.org/t/{z}/{x}/{y}.png"] } }, layers: [{ id: "background", type: "background", paint: { "background-color": "#fff" } }, { id: "t", type: "raster", source: "t" }] } });
    return route.fulfill({ contentType: "image/png", body: PIXEL });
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
  await expect(card.getByRole("link", { name: "Google Maps" })).toHaveAttribute("href", /google\.com\/maps\/search\/\?api=1&query=AC%20Hotel%20Firenze/);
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
  // Still down: the note comes back.
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("The map background isn't loading.")).toBeVisible();
  await mapWorks(page);
  const tile = page.waitForResponse((r) => r.url().includes("/t/") && r.ok());
  await page.getByRole("button", { name: "Try again" }).click();
  await tile;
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
  // The map keeps up with a place picked while it was covered.
  await page.getByRole("button", { name: /^Los Cabos/ }).click();
  await page.getByRole("button", { name: "Show map" }).click();
  await expect(page.locator(".map")).toBeVisible();
  await expect(page.locator(".pin").first()).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("typing before the list of places arrives is kept", async ({ page }) => {
  let arrive = () => {};
  const held = new Promise<void>((done) => (arrive = done));
  await page.route("**/data/*/places.json", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/");
  await look(page, "maui");
  await expect(page.getByText("Loading places…")).toBeVisible();
  arrive();
  await expect(page.getByRole("option", { name: /^Maui/ })).toBeVisible();
  await expect(page.getByRole("combobox")).toHaveValue("maui");
});

test("a crowded pin never zooms out", async ({ page }) => {
  // Twelve hotels a few steps apart, which the first view of a place doesn't separate.
  await page.route("**/data/*/it.json", async (route) => {
    const file = await (await route.fetch()).json();
    file.hotels.slice(0, 12).forEach((h: unknown[], i: number) => { h[5] = 43.77 + i * 0.0004; h[6] = 11.25; });
    file.hotels.splice(12);
    await route.fulfill({ json: file });
  });
  await page.goto("/?in=tuscany-it");
  const crowd = page.locator(".pin.many", { hasText: /^12$/ });
  await crowd.click();
  await expect(crowd).toHaveCount(0);
  await expect(page.locator(".pin").nth(1)).toBeVisible();
});

test("focus goes to an opened hotel and back to its row", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^Tuscany/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await list(page).getByRole("button", { name: "AC Hotel Pisa" }).press("Enter");
  await expect(page.getByRole("heading", { name: "AC Hotel Pisa" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("region", { name: "AC Hotel Pisa" })).toHaveCount(0);
  await expect(list(page).getByRole("button", { name: "AC Hotel Pisa" })).toBeFocused();
});

test("after tapping the open hotel's pin, the list still moves the map", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  const pin = page.getByRole("button", { name: /^Chapter Chianti/ }).and(page.locator(".pin"));
  await pin.click();
  await pin.click();
  await page.keyboard.press("Escape");
  await list(page).getByRole("button", { name: "AC Hotel Firenze" }).click();
  await expect(page.locator(".pin.lit")).toHaveAttribute("data-tip", "AC Hotel Firenze");
  // Its own pin, which it only gets once the map has moved in.
  await expect(page.locator(".pin.lit:not(.many)")).toHaveCount(1);
});

test("a small phone on its side has a map, and turning it keeps the place in view", async ({ page }) => {
  test.skip(!phone(page), "phones only");
  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto("/?in=tuscany-it");
  await expect(page.locator(".pin").nth(1)).toBeInViewport();
  const map = (await page.locator(".map").boundingBox())!;
  expect(map.height).toBeGreaterThan(200);
  expect(map.width).toBeGreaterThan(250);
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(page.locator(".pin").first()).toBeInViewport();
});

test("a map with no room shows its place once it has some", async ({ page }) => {
  test.skip(!phone(page), "phones only");
  await page.addInitScript(() => document.addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.id = "squeeze";
    style.textContent = ".map { width: 60px }";
    document.head.append(style);
  }));
  await page.goto("/?in=tuscany-it");
  // The whole world: every hotel in one pin.
  await expect(page.locator(".pin")).toHaveCount(1);
  await page.evaluate(() => document.getElementById("squeeze")!.remove());
  await expect(page.locator(".pin").nth(2)).toBeInViewport();
});

test("closing a list of nearby hotels puts the focus on the results", async ({ page }) => {
  await page.route("**/data/*/it.json", async (route) => {
    const file = await (await route.fetch()).json();
    file.hotels.splice(3);
    file.hotels.forEach((h: unknown[]) => { h[5] = 43.77; h[6] = 11.25; });
    await route.fulfill({ json: file });
  });
  await page.goto("/?in=tuscany-it");
  await page.locator(".pin.many").click();
  await expect(page.getByRole("region", { name: "Hotels here" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});

test("moving the map off the place offers to search there", async ({ page }) => {
  await page.goto("/?in=tuscany-it~maui-us-hi&at=maui-us-hi");
  await expect(page.locator(".pin").first()).toBeVisible();
  const here = page.getByRole("button", { name: "Search here" });
  await expect(here).toHaveCount(0);
  await page.getByRole("button", { name: "Zoom out" }).click();
  await expect(here).toBeVisible();
  // Back over the place, the offer goes.
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(here).toHaveCount(0);

  for (let i = 0; i < 3; i++) {
    await page.getByRole("button", { name: "Zoom out" }).click();
    await page.waitForTimeout(400);
  }
  await here.click();
  const title = page.locator(".total h1");
  await expect(here).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Your places" }).getByRole("button")).toHaveText([/^Tuscany 36$/, /^Map area \d+$/]);
  // Hawaii Island is in view now too.
  await expect(list(page).getByText("Fairmont Orchid")).toBeVisible();
  await expect(page).toHaveURL(/in=tuscany-it~@-[\d.]+,[\d.]+,-[\d.]+,[\d.]+&at=@/);
  const count = await title.innerText();
  await page.reload();
  await expect(title).toHaveText(count);
  await expect(here).toHaveCount(0);
  await page.goBack();
  await expect(title).toContainText("24 hotels");
});

test("too much of the world asks for a closer look, and an empty area says so", async ({ page }) => {
  await page.goto("/?in=@-40,20,-39,21&chain=hilton");
  await expect(page.locator(".total h1")).toHaveText(/^0 hotels/);
  await expect(page.getByText("None of the seven chains has a hotel in the map area.")).toBeVisible();
  const far = page.getByRole("button", { name: "Zoom in to search here" });
  for (let i = 0; i < 9 && !(await far.isVisible()); i++) {
    await page.getByRole("button", { name: "Zoom out" }).click();
    await page.waitForTimeout(400);
  }
  await expect(far).toBeDisabled();
});

test("pins carry their chain's color, and the list is the key", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  const swatch = list(page).locator(".chain", { hasText: "Marriott" }).locator(".swatch");
  const pin = page.getByRole("button", { name: /^Chapter Chianti/ }).and(page.locator(".pin"));
  const paint = (el: Element) => getComputedStyle(el).backgroundColor;
  expect(await pin.locator(".dot").evaluate(paint)).toBe(await swatch.evaluate(paint));
});

test("zooming in beside a place offers to search there", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  await expect(page.locator(".pin").nth(1)).toBeVisible();
  const map = (await page.locator(".map").boundingBox())!;
  // The sea, on the left edge of the first view.
  await page.mouse.move(map.x + 20, map.y + map.height * 0.55);
  for (let i = 0; i < 12 && (await page.locator(".pin").count()); i++) {
    await page.mouse.wheel(0, -300);
    await page.waitForTimeout(300);
  }
  await expect(page.getByRole("button", { name: "Search here" })).toBeVisible();
});

test("an area opened on another shape of screen offers the rest", async ({ page }) => {
  // A tall sliver, which leaves most of any screen unsearched, and then one that fits.
  await page.goto("/?in=@11.2,43.0,11.3,44.0");
  await expect(page.getByRole("button", { name: "Search here" })).toBeVisible();
  await page.getByRole("button", { name: "Search here" }).click();
  await expect(page.getByRole("button", { name: "Search here" })).toHaveCount(0);
});

test("opening a hotel never offers to search", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  await expect(page.locator(".pin").nth(1)).toBeVisible();
  await list(page).getByRole("button", { name: "Renaissance Tuscany" }).click();
  await expect(page.locator(".pin.lit")).toBeVisible();
  await page.waitForTimeout(900);
  await expect(page.getByRole("button", { name: "Search here" })).toHaveCount(0);
});

test("opening a hotel from far out leaves no advice to zoom in", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  await expect(page.locator(".pin").nth(1)).toBeVisible();
  const far = page.getByRole("button", { name: "Zoom in to search here" });
  for (let i = 0; i < 9 && !(await far.isVisible()); i++) {
    await page.getByRole("button", { name: "Zoom out" }).click();
    await page.waitForTimeout(400);
  }
  await expect(far).toBeVisible();
  await list(page).getByRole("button", { name: /^Chapter Chianti/ }).click();
  await expect(far).toHaveCount(0);
});
