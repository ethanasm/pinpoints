import { expect, test, type Page } from "@playwright/test";

// The map's own server is never contacted: by default it fails, which is also what the page must
// survive. Tests that want a working map ask for one.
const TILES = "https://tiles.openfreemap.org/**";
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
/** The credits that come with the real map. */
const CREDITS = '<a href="https://openfreemap.org">OpenFreeMap</a> <a href="https://www.openmaptiles.org/">© OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const phone = (page: Page) => page.viewportSize()!.width < 760;

const GOOGLE = "https://maps.googleapis.com/**";

test.beforeEach(async ({ page }) => {
  await page.route(TILES, (route) => route.abort());
  await page.route(GOOGLE, (route) => route.abort());
});

async function mapWorks(page: Page): Promise<void> {
  await page.route(TILES, (route) => {
    const url = route.request().url();
    if (url.endsWith("/styles/positron")) return route.fulfill({ json: { version: 8, sources: { t: { type: "raster", tileSize: 256, attribution: CREDITS, tiles: ["https://tiles.openfreemap.org/t/{z}/{x}/{y}.png"] } }, layers: [{ id: "background", type: "background", paint: { "background-color": "#fff" } }, { id: "t", type: "raster", source: "t" }] } });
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
  await page.keyboard.press("ControlOrMeta+A");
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

test("the map can still be tried again with a hotel open", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  await expect(page.getByText("The map background isn't loading.")).toBeVisible();
  await list(page).getByRole("button", { name: "AC Hotel Firenze" }).click();
  await expect(page.getByRole("region", { name: "AC Hotel Firenze" })).toBeVisible();
  await mapWorks(page);
  await page.locator(".trouble").getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("The map background isn't loading.")).toHaveCount(0);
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

test("the support page opens from the credits, and says how to reach us", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "About and credits" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Support" }).click();
  await expect(page).toHaveURL("/support");
  await expect(page.getByRole("heading", { level: 1, name: "Support" })).toBeVisible();
  await expect(page.getByRole("link", { name: "pinpoints@ethanasm.me" })).toHaveAttribute("href", "mailto:pinpoints@ethanasm.me");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole("link", { name: "Open Pinpoints" }).click();
  await expect(page.getByRole("heading", { name: "Where are you headed?" })).toBeVisible();
});

for (const [link, path] of [["Privacy policy", "/privacy"], ["Terms", "/terms"]] as const) {
  test(`${path} opens from the start screen, and shows only a name and an email address`, async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: link, exact: true }).click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1, name: link })).toBeVisible();
    await expect(page.getByRole("link", { name: "pinpoints@ethanasm.me" }).first()).toHaveAttribute("href", "mailto:pinpoints@ethanasm.me");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
    // Nothing left to fill in, and no other address.
    const text = await page.locator("body").innerText();
    expect(text).not.toContain("[");
    expect(new Set(text.match(/\S+@[\w.]*\w/g))).toEqual(new Set(["pinpoints@ethanasm.me"]));
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the support page can still be read", async ({ page }) => {
    await page.goto("/support");
    await expect(page.getByRole("heading", { level: 1, name: "Support" })).toBeVisible();
    await expect(page.getByRole("link", { name: "pinpoints@ethanasm.me" })).toBeVisible();
  });
  for (const [name, path] of [["Privacy policy", "/privacy"], ["Terms", "/terms"]] as const) {
    test(`so can ${path}`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    });
  }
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

/** The pins that the map's credits cover, by name. */
const underCredits = (page: Page) => page.evaluate(() => {
  const credits = document.querySelector(".maplibregl-ctrl-attrib")!.getBoundingClientRect();
  return [...document.querySelectorAll(".pin")].filter((pin) => {
    const dot = pin.querySelector(".dot")!.getBoundingClientRect();
    return dot.left < credits.right && dot.right > credits.left && dot.top < credits.bottom && dot.bottom > credits.top;
  }).map((pin) => pin.getAttribute("aria-label"));
});

for (const [width, height] of [[320, 480], [320, 568], [360, 640], [375, 553], [390, 664], [568, 320], [667, 375]] as const) {
  test(`the credits show and cover no pin on a ${width}x${height} phone`, async ({ page }) => {
    test.skip(!phone(page), "phones only");
    await mapWorks(page);
    await page.setViewportSize({ width, height });
    for (const place of ["tuscany-it", "los-cabos-mx-bcs", "napa-valley"]) {
      await page.goto(`/?in=${place}`);
      await expect(page.locator(".pin").first()).toBeInViewport();
      await expect(page.locator(".maplibregl-ctrl-attrib").getByRole("link", { name: "OpenStreetMap" })).toBeInViewport({ ratio: 1 });
      expect(await underCredits(page)).toEqual([]);
    }
  });
}

test("credits that need a second line cover no pin either", async ({ page }) => {
  test.skip(!phone(page), "phones only");
  await mapWorks(page);
  // Fonts differ a little from phone to phone.
  await page.addInitScript(() => document.addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.textContent = ".maplibregl-ctrl-attrib { letter-spacing: 0.4px }";
    document.head.append(style);
  }));
  await page.setViewportSize({ width: 375, height: 553 });
  await page.goto("/?in=tuscany-it");
  await expect(page.locator(".maplibregl-ctrl-attrib").getByRole("link", { name: "OpenStreetMap" })).toBeInViewport({ ratio: 1 });
  expect((await page.locator(".maplibregl-ctrl-attrib").boundingBox())!.height).toBeGreaterThan(36);
  expect(await underCredits(page)).toEqual([]);
});

test("the place stays whole when a phone's browser takes some of the height", async ({ page }) => {
  test.skip(!phone(page), "phones only");
  await mapWorks(page);
  await page.setViewportSize({ width: 750, height: 402 });
  await page.goto("/?in=tuscany-it");
  await expect(page.locator(".maplibregl-ctrl-attrib").getByRole("link", { name: "OpenStreetMap" })).toBeVisible();
  const cut = () => page.evaluate(() => {
    const map = document.querySelector(".map")!.getBoundingClientRect();
    return [...document.querySelectorAll(".pin .dot")].filter((dot) => dot.getBoundingClientRect().top < map.top || dot.getBoundingClientRect().bottom > map.bottom).length;
  });
  for (const size of [{ width: 750, height: 320 }, { width: 390, height: 664 }]) {
    await page.setViewportSize(size);
    await expect.poll(cut).toBe(0);
    await expect.poll(() => underCredits(page)).toEqual([]);
  }
  // Once the person has moved the map, it stays where they put it.
  await page.getByRole("button", { name: "Zoom in" }).click();
  const biggest = async () => Math.max(...(await page.locator(".pin.many .dot").allTextContents()).map(Number));
  let before = 0;
  await expect.poll(async () => { const was = before; before = await biggest(); return was === before; }, { intervals: [500] }).toBe(true);
  await page.setViewportSize({ width: 390, height: 640 });
  // Showing the place again would zoom out, and join more hotels into one pin.
  await page.waitForTimeout(400);
  expect(await biggest()).toBe(before);
});

for (const [width, height] of [[320, 480], [375, 667], [360, 740]] as const) {
  test(`hotels opened from the list on a ${width}x${height} phone show clear of the credits`, async ({ page }) => {
    test.skip(!phone(page), "phones only");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mapWorks(page);
    await page.setViewportSize({ width, height });
    await page.goto("/?in=tuscany-it");
    await expect(page.locator(".maplibregl-ctrl-attrib").getByRole("link", { name: "OpenStreetMap" })).toBeVisible();
    // The last one is among others under a numbered pin.
    for (const id of ["hilton", "marriott", "marriott:flrwh"]) {
      const row = page.locator(`[data-hotel^="${id}"]`).last();
      await row.click();
      const pin = page.locator(".pin.lit .dot");
      await expect(pin).toHaveCount(1);
      await expect.poll(() => pin.evaluate((dot) => {
        const [at, map, credits] = [dot, document.querySelector(".map")!, document.querySelector(".maplibregl-ctrl-attrib")!].map((e) => e.getBoundingClientRect());
        return [Math.max(0, map!.top - at!.top), Math.max(0, at!.bottom - credits!.top)];
      }), { message: id }).toEqual([0, 0]);
      await page.getByRole("button", { name: "Close" }).click();
    }
  });
}

test("a small phone on its side has room for the filters' names", async ({ page }) => {
  test.skip(!phone(page), "phones only");
  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto("/?in=tuscany-it&chain=marriott");
  const cut = (text: string) => page.locator(".drop span", { hasText: text }).evaluate((name) => name.scrollWidth > name.clientWidth);
  await expect(page.getByRole("button", { name: "Marriott Bonvoy", exact: true })).toBeVisible();
  expect(await cut("Marriott Bonvoy")).toBe(false);
  expect(await cut("All brands")).toBe(false);
  // The count keeps to one line, with its buttons under it.
  const title = page.locator(".total h1");
  await expect(title).toHaveText("11 of 36 hotels in Tuscany");
  expect((await title.boundingBox())!.height).toBeLessThan(30);
  await expect(page.getByRole("button", { name: "Clear filters" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Full list" })).toBeInViewport({ ratio: 1 });
});

test("a phone on its side keeps everything clear of its camera and corners", async ({ page, browserName }) => {
  test.skip(!phone(page) || browserName !== "chromium", "only Chromium can pretend to have a camera there");
  const [width, height, inset] = [874, 330, 62];
  await page.setViewportSize({ width, height });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { left: inset, right: inset, bottom: 20 } });
  /** What there is to read or tap, that isn't all between the two edges. */
  const hidden = (within: string) => page.locator(within).evaluateAll((all, [from, to]) => all.filter((el) => {
    const { left, right, width } = el.getBoundingClientRect();
    return width && (left < from! || right > to!);
  }).map((el) => el.className || el.textContent), [inset, width - inset]);
  await page.goto("/");
  await expect(page.locator(".tile")).toHaveCount(5);
  expect(await hidden(".start :is(h1, h2, p, button, .field)")).toEqual([]);
  await page.goto("/?in=tuscany-it");
  await expect(page.locator(".pin").first()).toBeVisible();
  expect(await hidden(".pin .dot, header :is(button, .field), .side :is(h1, h2, .row, .swatch), .maplibregl-ctrl button")).toEqual([]);
  await page.goto("/?in=maui-us-hi");
  await expect(page.locator(".pin").first()).toBeVisible();
  expect(await hidden(".pin .dot")).toEqual([]);
  await page.goto("/?in=tuscany-it");
  await expect(page.locator(".pin").first()).toBeVisible();
  // The map itself still reaches the edge.
  const map = (await page.locator(".map").boundingBox())!;
  expect(map.x + map.width).toBe(width);
  for (const menu of ["All chains", "All brands"]) {
    await page.getByRole("button", { name: menu }).click();
    expect(await hidden("dialog")).toEqual([]);
    // Which would bring up the keyboard, over the choices.
    await expect(page.locator("dialog input")).not.toBeFocused();
    await page.keyboard.press("Escape");
  }
  await list(page).getByRole("button", { name: "AC Hotel Firenze" }).click();
  await expect(page.getByRole("region", { name: "AC Hotel Firenze" })).toBeVisible();
  expect(await hidden(".card")).toEqual([]);
  // Its pin is beside the card, clear of the zoom buttons and the camera, also when a link opens it.
  for (const again of [false, true]) {
    if (again) await page.reload();
    await expect(page.locator(".pin.lit.on")).toHaveCount(1);
    await expect.poll(() => page.evaluate((edge) => {
      const [pin, card, zoom] = [".pin.lit .dot", ".card", ".maplibregl-ctrl-group"].map((it) => document.querySelector(it)!.getBoundingClientRect());
      return pin!.left > card!.right && pin!.right < edge && pin!.top > zoom!.bottom;
    }, width - inset)).toBe(true);
    expect(await page.locator(".pin.lit").evaluate((pin) => getComputedStyle(pin, "::after").display)).toBe("none");
  }
});

test("a page that turns or widens after it loads keeps its pins in view", async ({ page }) => {
  test.skip(!phone(page), "phones only");
  await mapWorks(page);
  // Upright, then on its side.
  await page.setViewportSize({ width: 402, height: 700 });
  await page.goto("/?in=tuscany-it");
  await expect(page.locator(".pin").nth(1)).toBeInViewport();
  await page.setViewportSize({ width: 874, height: 330 });
  await expect.poll(() => page.evaluate(() => {
    const map = document.querySelector(".map")!.getBoundingClientRect();
    return [...document.querySelectorAll(".pin .dot")].map((dot) => dot.getBoundingClientRect()).filter((dot) => dot.top < map.top || dot.bottom > map.bottom || dot.right > map.right || dot.left < map.left).length;
  })).toBe(0);
  await expect.poll(() => underCredits(page)).toEqual([]);
  // Safari can start a new tab narrower than the screen. The card moves over the map when it widens.
  await page.setViewportSize({ width: 750, height: 330 });
  await list(page).getByRole("button", { name: "AC Hotel Firenze" }).click();
  await page.reload();
  await expect(page.locator(".pin.lit")).toBeInViewport();
  await page.setViewportSize({ width: 874, height: 330 });
  await expect.poll(() => page.evaluate(() => document.querySelector(".pin.lit .dot")!.getBoundingClientRect().left > document.querySelector(".card")!.getBoundingClientRect().right)).toBe(true);
});

test("a resize leaves the map on a group opened after a hotel", async ({ page }) => {
  await mapWorks(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?in=tuscany-it");
  await page.getByRole("button", { name: /^La Roqqa/ }).and(page.locator(".pin")).click();
  await expect(page.locator(".pin.lit")).toHaveCount(1);
  const biggest = Math.max(...(await page.locator(".pin.many .dot").allTextContents()).map(Number));
  await page.locator(".pin.many", { hasText: String(biggest) }).dispatchEvent("click"); // a phone's card can be over it
  // The hotel is far from the group, and stays off the map.
  await expect(page.locator(".pin.lit")).toHaveCount(0);
  const { width, height } = page.viewportSize()!;
  await page.setViewportSize({ width, height: height - 60 });
  await page.waitForTimeout(500);
  await expect(page.locator(".pin.lit")).toHaveCount(0);
});

test("an upright tablet has room for the open hotel's name", async ({ page }) => {
  test.skip(phone(page), "not for phones");
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/?in=tuscany-it");
  await list(page).getByRole("button", { name: "AC Hotel Firenze" }).click();
  const pin = page.locator(".pin.lit:not(.many)");
  await expect(pin).toHaveCount(1);
  await expect.poll(() => pin.evaluate((el) => {
    const { left, width } = el.getBoundingClientRect();
    return left + width / 2 + parseFloat(getComputedStyle(el, "::after").width) / 2 < innerWidth;
  })).toBe(true);
});

test("hovering names a pin in a short window too", async ({ page }) => {
  test.skip(phone(page), "phones have no hover");
  await page.setViewportSize({ width: 1280, height: 480 });
  await page.goto("/?in=tuscany-it");
  await expect(page.locator(".pin").first()).toBeVisible();
  await list(page).getByRole("button", { name: "AC Hotel Firenze" }).hover();
  await expect(page.locator(".pin.lit")).toHaveCount(1);
  expect(await page.locator(".pin.lit").evaluate((pin) => getComputedStyle(pin, "::after").display)).not.toBe("none");
});

test("a page pushed off to the side comes back, but a zoomed one stays put", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".tile")).toHaveCount(5);
  // Only Safari does either, so this stands in for it.
  const moves = await page.evaluate(() => {
    let moves = 0;
    window.scrollTo = () => { moves++; };
    return [[-62, 1], [100, 1], [-62, 2]].map(([x, scale]) => {
      moves = 0;
      Object.defineProperty(window, "scrollX", { value: x, configurable: true });
      Object.defineProperty(window, "visualViewport", { value: { scale }, configurable: true });
      window.dispatchEvent(new Event("scroll"));
      return moves;
    });
  });
  expect(moves).toEqual([1, 0, 0]);
});

test("nothing behind a dialog has a color that Safari would leave behind the clock", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  const behind = () => page.locator("dialog").evaluate((el) => getComputedStyle(el, "::backdrop").backgroundColor);
  const dimmed = () => page.locator("dialog").evaluate((el) => getComputedStyle(el, "::backdrop").backgroundImage);
  await page.getByRole("button", { name: "All chains" }).click();
  expect(await behind()).toBe("rgba(0, 0, 0, 0)");
  if (phone(page)) expect(await dimmed()).toContain("0.45");
  await page.keyboard.press("Escape");
  if (!phone(page)) return;
  await page.getByRole("button", { name: /^Places:/ }).click();
  expect(await behind()).toBe("rgba(0, 0, 0, 0)");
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

test("zooming in beside a place offers to search there", async ({ page, browserName, isMobile }) => {
  test.skip(browserName === "webkit" && isMobile, "Playwright has no mouse wheel there");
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

/** Stands in for Google's code: notes what is asked for, and answers as told. */
async function googleWorks(page: Page, answer: "found" | "nothing" | "limit" | "limit halfway" | "refused" | "late" | "neighbour"): Promise<{ loads: number }> {
  const seen = { loads: 0 };
  await page.route(GOOGLE, (route) => {
    seen.loads++;
    return route.fulfill({ contentType: "text/javascript", body: `
      window.asked = [];
      const how = ${JSON.stringify(answer)};
      class Part extends HTMLElement {
        connectedCallback() {
          // Like Google's, it does nothing without both a request and something to show.
          if (this.children.length < 2) return;
          asked.push(Object.fromEntries([...this.firstElementChild.attributes].map((a) => [a.name, a.value])));
          setTimeout(() => this.dispatchEvent(new Event(this.answer() ? "gmp-load" : "gmp-error")), how === "late" && this.localName.includes("details") ? 11_000 : 50);
        }
      }
      customElements.define("gmp-place-search", class extends Part {
        answer() {
          // In the middle of where it was told to look, or 200 m north of there.
          const [south, west, north, east] = asked.at(-1)["location-restriction"].split(/[,|]/).map(Number);
          const at = { lat: () => (south + north) / 2 + (how === "neighbour" ? 0.002 : 0), lng: () => (west + east) / 2 };
          this.places = how === "nothing" ? [] : [{ id: "place-" + asked.length, location: at }];
          return how !== "limit";
        }
      });
      customElements.define("gmp-place-details-compact", class extends Part {
        answer() {
          this.append("4.6 stars");
          // Google's photos open in a dialog of its own, which can lose the focus to the page.
          const root = this.attachShadow({ mode: "open" });
          root.innerHTML = "<slot></slot><button>Photos</button><dialog style='box-sizing:border-box;width:100vw;height:100vh;max-width:none;max-height:none'><button>Next photo</button></dialog>";
          const [open, next] = root.querySelectorAll("button");
          open.onclick = () => next.parentElement.showModal();
          next.onclick = () => { next.disabled = true; next.blur(); };
          return how !== "limit halfway"; }
      });
      window.google = { maps: { importLibrary: async () => ({}) } };
      ${answer === "refused" ? "gm_authFailure();" : ""}
      googleReady();` });
  });
  return seen;
}
const asked = (page: Page) => page.evaluate(() => (window as unknown as { asked: Record<string, string>[] }).asked);

test("an open hotel shows Google's rating and photos, and nothing is asked before", async ({ page }) => {
  const seen = await googleWorks(page, "found");
  await page.goto("/?in=tuscany-it");
  await expect(list(page).getByText("AC Hotel Firenze")).toBeVisible();
  await page.waitForTimeout(700);
  expect(seen.loads).toBe(0);
  await list(page).getByRole("button", { name: "AC Hotel Firenze" }).click();
  const panel = page.getByRole("group", { name: "Rating and photos from Google Maps" });
  await expect(panel).toContainText("4.6 stars");
  const [first, second] = await asked(page);
  expect(second).toEqual({ place: "place-1" });
  expect(first!["text-query"]).toMatch(/^AC Hotel Firenze, .*Italy$/);
  expect(first!["max-result-count"]).toBe("1");
  const [south, west, north, east] = first!["location-restriction"]!.split(/[,|]/).map(Number) as [number, number, number, number];
  expect(north - south).toBeCloseTo(0.009, 3);
  expect(east).toBeGreaterThan(west);
  // Google's code is loaded once, however many hotels are opened.
  await page.keyboard.press("Escape");
  await list(page).getByRole("button", { name: "AC Hotel Pisa" }).click();
  await expect(panel).toContainText("4.6 stars");
  expect(await asked(page)).toHaveLength(4);
  expect(seen.loads).toBe(1);
  // A hotel opened before isn't looked up again.
  await page.keyboard.press("Escape");
  await list(page).getByRole("button", { name: "AC Hotel Firenze" }).click();
  await expect(panel).toContainText("4.6 stars");
  expect((await asked(page)).slice(4)).toEqual([{ place: "place-1" }]);
});

test("Google's name and the card's own Google Maps link only show when they are needed", async ({ page }) => {
  await googleWorks(page, "found");
  await page.goto("/?in=tuscany-it");
  await list(page).getByRole("button", { name: "AC Hotel Firenze" }).click();
  const card = page.getByRole("region", { name: "AC Hotel Firenze" });
  await expect(card).toContainText("4.6 stars");
  await expect(card.getByRole("link")).toHaveText(["Website"]);
  await expect(card.locator("gmp-place-name")).toHaveCount(0);
  // Another hotel 200 m away: say which one the rating is for.
  await googleWorks(page, "neighbour");
  await page.reload();
  await expect(card).toContainText("4.6 stars");
  await expect(card.locator("gmp-place-name")).toHaveCount(1);
});

test("Google's name shows for a hotel right beside another", async ({ page }) => {
  await googleWorks(page, "found");
  await page.goto("/?in=tuscany-it");
  await list(page).getByRole("button", { name: "The St. Regis Florence" }).click();
  const card = page.getByRole("region", { name: "The St. Regis Florence" });
  await expect(card).toContainText("4.6 stars");
  await expect(card.locator("gmp-place-name")).toHaveCount(1);
});

test("Google's name shows for a hotel with only a rough position", async ({ page }) => {
  await googleWorks(page, "found");
  await page.route("**/data/*/it.json", async (route) => {
    const file = await (await route.fetch()).json() as { hotels: unknown[][] };
    for (const hotel of file.hotels) if (hotel[2] === "AC Hotel Firenze") hotel[9] = 1;
    await route.fulfill({ json: file });
  });
  await page.goto("/?in=tuscany-it");
  await list(page).getByRole("button", { name: "AC Hotel Firenze" }).click();
  const card = page.getByRole("region", { name: "AC Hotel Firenze" });
  await expect(card).toContainText("4.6 stars");
  await expect(card.locator("gmp-place-name")).toHaveCount(1);
});

test("a slow Google doesn't keep the card without a link to Google Maps", async ({ page }) => {
  await googleWorks(page, "found");
  let answer = () => {};
  await page.route(GOOGLE, async (route) => {
    await new Promise<void>((done) => { answer = done; });
    await route.fallback();
  });
  await page.goto("/?in=tuscany-it");
  await list(page).getByRole("button", { name: "AC Hotel Firenze" }).click();
  const card = page.getByRole("region", { name: "AC Hotel Firenze" });
  const link = card.getByRole("link", { name: "Google Maps" });
  await expect(card).toBeVisible();
  await expect(link).toBeVisible({ timeout: 6000 });
  // Google's panel has a link of its own.
  answer();
  await expect(card).toContainText("4.6 stars");
  await expect(link).toHaveCount(0);
});

test("Escape closes Google's photos first, then the hotel", async ({ page }) => {
  await googleWorks(page, "found");
  await page.goto("/?in=tuscany-it");
  await list(page).getByRole("button", { name: "AC Hotel Firenze" }).click();
  const card = page.getByRole("region", { name: "AC Hotel Firenze" });
  await card.getByRole("button", { name: "Photos" }).click();
  await card.getByRole("button", { name: "Next photo" }).click();
  await page.keyboard.press("Escape");
  await expect(card.getByRole("button", { name: "Next photo" })).toHaveCount(0);
  await expect(card).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
});

test("hotels passed over quickly don't use up the daily limit", async ({ page }) => {
  await googleWorks(page, "found");
  await page.goto("/?in=tuscany-it");
  await list(page).getByRole("button", { name: "AC Hotel Firenze" }).click();
  await page.keyboard.press("Escape");
  await list(page).getByRole("button", { name: "AC Hotel Pisa" }).click();
  await expect(page.getByRole("group", { name: "Rating and photos" })).toContainText("4.6 stars");
  expect((await asked(page)).flatMap((q) => q["text-query"]?.slice(0, 13) ?? [])).toEqual(["AC Hotel Pisa"]);
});

for (const answer of ["nothing", "limit", "limit halfway", "refused", "blocked"] as const) {
  test(`without an answer from Google (${answer}), the card is as it was`, async ({ page }) => {
    if (answer !== "blocked") await googleWorks(page, answer);
    await page.goto("/?in=tuscany-it");
    await list(page).getByRole("button", { name: "AC Hotel Firenze" }).click();
    const card = page.getByRole("region", { name: "AC Hotel Firenze" });
    await expect(card.getByRole("group", { name: "Rating and photos" })).toHaveCount(0);
    await expect(card.getByRole("link", { name: "Google Maps" })).toBeVisible();
  });
}

test("an answer that comes too late doesn't bring the panel back", async ({ page }) => {
  await page.clock.install();
  await googleWorks(page, "late");
  await page.goto("/?in=tuscany-it");
  await list(page).getByRole("button", { name: "AC Hotel Firenze" }).click();
  const panel = page.getByRole("group", { name: "Rating and photos" });
  await expect(panel).toBeVisible();
  // Both the search and the details have been asked for. The card waits 10 seconds, and the answer takes 11.
  await expect.poll(async () => (await asked(page))?.length).toBe(2);
  await page.clock.fastForward(10_000);
  await expect(panel).toHaveCount(0);
  await page.clock.fastForward(1500);
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("region", { name: "AC Hotel Firenze" }).getByRole("link", { name: "Google Maps" })).toBeVisible();
});

test("once Google refuses the key, other hotels don't wait for it", async ({ page }) => {
  await googleWorks(page, "refused");
  await page.goto("/?in=tuscany-it");
  await list(page).getByRole("button", { name: "AC Hotel Firenze" }).click();
  const panel = page.getByRole("group", { name: "Rating and photos" });
  await expect(panel).toHaveCount(0);
  await page.keyboard.press("Escape");
  await list(page).getByRole("button", { name: "AC Hotel Pisa" }).click();
  const card = page.getByRole("region", { name: "AC Hotel Pisa" });
  await expect(card).toBeVisible();
  expect(await panel.count()).toBe(0);
  await expect(card.getByRole("link", { name: "Google Maps" })).toBeVisible();
});

test("the page says whose ratings and photos they are", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "About and credits" }).click();
  const about = page.getByRole("dialog", { name: "About Pinpoints" });
  await expect(about.getByRole("link", { name: "Google Maps terms" })).toHaveAttribute("href", "https://maps.google.com/help/terms_maps/");
  await expect(about.getByRole("link", { name: "Google Privacy Policy" })).toHaveAttribute("href", "https://policies.google.com/privacy");
});
