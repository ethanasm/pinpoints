import { expect, test, type Page } from "@playwright/test";

// The map's own server is never contacted: by default it fails, which is also what the page must
// survive. Tests that want a working map ask for one.
const TILES = "https://tiles.openfreemap.org/**";
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
/** The credits that come with the real map. */
const CREDITS = '<a href="https://openfreemap.org">OpenFreeMap</a> <a href="https://www.openmaptiles.org/">© OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const phone = (page: Page) => page.viewportSize()!.width < 760;

/** The start of the hotels, which is the start of the whole site until there is Explore. */
const HOME = process.env.PINPOINTS_NEXT === "1" ? "/?hotels" : "/";
/** The new look gives a tablet held upright a phone's layout. */
const UPRIGHT = process.env["PINPOINTS_NEXT"] === "1";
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

/** Goes to the one search and types. */
async function look(page: Page, text: string): Promise<void> {
  await page.getByRole("combobox").click();
  await page.keyboard.type(text);
}

const list = (page: Page) => page.locator(".panel .list");
const title = (page: Page) => page.locator(".title h1");
const programs = (page: Page) => page.getByRole("group", { name: "Programs" });
/** The one pin, not the list's row of the same name. */
const pinOf = (page: Page, name: RegExp) => page.getByRole("button", { name }).and(page.locator(".pin"));
const biggest = async (page: Page) => Math.max(...(await page.locator(".pin.many .dot").allTextContents()).map(Number));

/** Drags the map by hand, from the middle of what's open of it. */
async function drag(page: Page, across: number, down: number): Promise<void> {
  const at = await page.locator(".over").evaluate((over) => { const { left, top, width, height } = over.getBoundingClientRect(); return [left + width / 2, top + height / 2]; });
  // Not from a pin, which would be pressed.
  const [x, y] = await page.evaluate(([x, y]) => {
    for (let r = 0; r < 160; r += 8) for (const [a, b] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r]]) if (document.elementFromPoint(x! + a!, y! + b!)?.matches("canvas")) return [x! + a!, y! + b!];
    return [x!, y!];
  }, at);
  await page.mouse.move(x!, y!);
  await page.mouse.down();
  await page.mouse.move(x! + across / 2, y! + down / 2, { steps: 4 });
  await page.mouse.move(x! + across, y! + down, { steps: 4 });
  // Held still, so that it doesn't glide on.
  await page.waitForTimeout(150);
  await page.mouse.up();
}
/** Zooms out like a person does: with the buttons, or on a phone, which has none, with the wheel. High on the map, so that what is south comes up from behind the list. */
async function zoomOut(page: Page): Promise<void> {
  if (!phone(page)) await page.getByRole("button", { name: "Zoom out" }).click();
  else { await page.mouse.move(60, 230); for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 400); await page.waitForTimeout(80); } }
  await page.waitForTimeout(400);
}

test("the start screen asks where, and stays out of search engines", async ({ page }) => {
  await page.goto(HOME);
  await expect(page.getByRole("heading", { name: "Where are you headed?" })).toBeVisible();
  await expect(page.getByText("Not affiliated")).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
  await expect(page.locator(".tries button")).toHaveCount(5);
  await page.getByRole("button", { name: /^Tuscany/ }).click();
  await expect(page.getByRole("heading", { name: /^36 hotels in Tuscany/ })).toBeVisible();
  await expect(page).toHaveTitle("Tuscany hotels · Pinpoints");
});

test("the map goes from the globe to a place in one flight", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await mapWorks(page);
  await page.goto(HOME);
  await expect(page.locator(".ground.here")).toBeAttached();
  await page.getByRole("button", { name: /^Tuscany/ }).click();
  // The map is the same one, not a new one.
  await page.locator(".ground").evaluate((el) => { el.dataset["same"] = "yes"; });
  await expect(pinOf(page, /^La Roqqa/)).toBeInViewport({ timeout: 15_000 });
  await expect(page.locator(".ground")).toHaveAttribute("data-same", "yes");
  await expect(title(page)).toHaveText("36 hotels in Tuscany");
});

test("a place can be found with the keyboard alone", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  // Only places are offered here, so airports and trains don't join the list halfway.
  await page.getByRole("button", { name: "Add another place" }).press("Enter");
  await page.keyboard.type("ma");
  const options = page.getByRole("option");
  await expect(options.first()).toContainText("Maui");
  await expect(options.first()).toContainText("24 hotels");
  await expect(options.first()).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("hawaii");
  await expect(options).toHaveCount(3);
  await page.keyboard.press("ArrowDown");
  await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("combobox")).toHaveAttribute("aria-activedescendant", "hit-1");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(options.nth(2)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(title(page)).toContainText("hotels in");
  await expect(page.getByRole("option")).toHaveCount(0);
});

test("a search that finds nothing says so, and Escape leaves", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  await page.getByRole("button", { name: "Add another place" }).click();
  const field = page.getByRole("combobox");
  await expect(field).toHaveAttribute("aria-controls", "hits");
  await page.keyboard.type("zzzz");
  await expect(page.getByText("We couldn't find “zzzz”.")).toBeVisible();
  await expect(page.getByRole("option")).toHaveCount(0);
  await expect(field).not.toHaveAttribute("aria-activedescendant");
  await field.fill("maui");
  await expect(page.getByRole("option", { selected: true })).toHaveAttribute("id", "hit-0");
  await expect(field).toHaveAttribute("aria-activedescendant", "hit-0");
  await field.fill("zzzz");
  await expect(page.getByText("We couldn't find “zzzz”.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByText("We couldn't find")).toHaveCount(0);
  await expect(field).toHaveAttribute("aria-expanded", "false");
  await expect(field).not.toHaveAttribute("aria-controls");
  await expect(field).not.toHaveAttribute("aria-activedescendant");
});

/** What has the focus, and whether it can be seen: nothing lies over its middle. */
const focused = (page: Page) => page.evaluate(() => {
  const el = document.activeElement!;
  const { left, top, width, height } = el.getBoundingClientRect();
  const at = document.elementFromPoint(left + width / 2, top + height / 2);
  return { name: el.getAttribute("aria-label") ?? el.textContent!.trim(), seen: !!at && (el.contains(at) || at.contains(el)) && !!width };
});

for (const [look, port] of [["", 0], [", in the new look", 2]] as const) {
  const site = `http://localhost:${Number(process.env.E2E_PORT ?? 5180) + port}`;
  test(`the phone reserves the hotel list's place while the data loads${look}`, async ({ page, isMobile }) => {
    test.skip(!isMobile, "only a phone has one row of programs and the footer inside the list");
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    await page.route("**/data/*/places.json", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(`${site}/?in=tuscany-it`);
    const results = page.locator(".panel .list");
    const top = async () => (await results.boundingBox())!.y;
    let before: number;
    try {
      await expect(title(page)).toContainText("Loading hotels");
      await page.evaluate(() => document.fonts.ready);
      before = await top();
      // Don't put links where the first rows are about to appear.
      await expect(results.locator(".end")).not.toBeInViewport();
    } finally {
      release();
    }
    await expect(title(page)).toHaveText("36 hotels in Tuscany");
    expect(Math.abs(await top() - before)).toBeLessThan(2);
    await expect(results.getByRole("button", { name: "AC Hotel Firenze" })).toBeVisible();
  });

  for (const [side, at, file] of [["Flights", "?fly=SFO", "routes"], ["Trains", "?train=paris-fr", "towns"], ...(port ? [["Explore", "?explore=SFO", "routes"] as const] : [])] as const) {
    test(`a footer link keeps the keyboard's focus when ${side} has loaded${look}`, async ({ page, browserName }) => {
      test.skip(browserName === "webkit", "Safari's Tab passes by buttons unless it is told not to");
      await page.route(/openfreemap/, (route) => route.abort());
      await page.clock.setFixedTime("2026-12-28T12:00:00Z");
      for (const key of ["Tab", "dialog", "none"]) {
        let release = () => {};
        const held = new Promise<void>((done) => (release = done));
        const data = `**/data/*/${file}.json`;
        await page.route(data, async (route) => { await held; await route.continue(); });
        await page.goto(`${site}/${at}`);
        await expect(page.getByText(/^Loading (flights|trains)…$/).first()).toBeVisible();
        if (key !== "none") {
          await page.locator(".foot a").first().focus();
          await page.keyboard.press("Shift+Tab");
          await expect.poll(() => focused(page)).toEqual({ name: "About and credits", seen: true });
        }
        if (key === "dialog") await page.keyboard.press("Enter");
        release();
        await expect(title(page)).toHaveText(/^\d/);
        // What opened it is gone by the time it shuts, so the same link on the new screen takes the focus.
        if (key === "dialog") { await expect(page.getByRole("dialog")).toBeVisible(); await page.keyboard.press("Escape"); await expect(page.getByRole("dialog")).toHaveCount(0); }
        if (key !== "none") {
          await expect.poll(() => focused(page)).toEqual({ name: "About and credits", seen: true });
          expect(await page.evaluate(() => document.activeElement!.matches(":focus-visible"))).toBe(true);
          await page.keyboard.press("Tab");
          await expect.poll(() => focused(page)).toEqual({ name: "Privacy policy", seen: true });
        } else {
          expect(await page.evaluate(() => !!document.activeElement!.closest(".foot"))).toBe(false);
          expect(await page.locator(".panel .list").evaluate((list) => list.scrollTop)).toBe(0);
        }
        await page.unroute(data);
      }
    });
  }

  test(`a footer link with the keyboard's focus stays in sight when the hotels arrive${look}`, async ({ page, browserName }) => {
    test.skip(browserName === "webkit", "Safari's Tab passes by buttons unless it is told not to");
    await page.route(/openfreemap/, (route) => route.abort());
    for (const key of ["Tab", "pointer"]) {
      let release = () => {};
      const held = new Promise<void>((done) => (release = done));
      const data = "**/data/*/places.json";
      await page.route(data, async (route) => { await held; await route.continue(); });
      await page.goto(`${site}/?in=tuscany-it`);
      await expect(title(page)).toContainText("Loading hotels");
      if (key === "Tab") {
        await title(page).focus();
        await page.keyboard.press("Tab");
        await expect.poll(() => focused(page)).toEqual({ name: "About and credits", seen: true });
      }
      release();
      await expect(title(page)).toHaveText("36 hotels in Tuscany");
      if (key === "Tab") await expect.poll(() => focused(page)).toEqual({ name: "About and credits", seen: true });
      // Without it the list starts from its top, as before.
      else expect(await page.locator(".panel .list").evaluate((list) => list.scrollTop)).toBe(0);
      await page.unroute(data);
    }
  });

  test(`the list stays where it was scrolled to when the map it follows moves${look}`, async ({ page, isMobile }) => {
    test.skip(isMobile, "it turns a mouse's wheel");
    await page.route(/openfreemap/, (route) => route.abort());
    // Low enough for the footer to be in the list.
    await page.setViewportSize({ width: 1000, height: 600 });
    await page.goto(`${site}/?in=tuscany-it`);
    await expect(title(page)).toHaveText("36 hotels in Tuscany");
    await page.locator(".list .end").getByRole("button", { name: "About and credits" }).click();
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await focused(page)).name).toBe("About and credits");
    const list = page.locator(".panel .list");
    await list.evaluate((el) => el.scrollTo(0, 0));
    await page.mouse.move(700, 300);
    for (const by of [-500, -500, 500]) {
      const was = await title(page).textContent();
      await page.mouse.wheel(0, by);
      await expect(title(page)).not.toHaveText(was!);
      await expect(title(page)).toContainText("in view");
      expect(await list.evaluate((el) => el.scrollTop)).toBe(0);
    }
  });

  test(`Tab never goes to what the search hides${look}`, async ({ page, browserName }) => {
    test.skip(browserName === "webkit", "Safari's Tab passes by buttons unless it is told not to");
    await page.route(/openfreemap/, (route) => route.abort());
    for (const [address, map] of [["/", true], ["/?in=tuscany-it", true], ["/?in=tuscany-it", false]] as const) {
      if (!map) await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
      await page.goto(site + address);
      if (address !== "/") await expect(title(page)).toHaveText("36 hotels in Tuscany");
      const field = page.getByRole("combobox");
      for (const key of ["Tab", "Shift+Tab"]) {
        await field.click();
        await page.keyboard.type("maui");
        await expect(page.getByRole("option").first()).toBeVisible();
        const stops: string[] = [];
        for (let i = 0; i < 4; i++) {
          await page.keyboard.press(key);
          // Past either end of the page the browser's own buttons come, and the page has no focus.
          if (await page.evaluate(() => document.activeElement === document.body)) continue;
          const { name, seen } = await focused(page);
          // Open only while the focus is still in it.
          await expect(field, `${address} ${key} ${i + 1}: ${name}`).toHaveAttribute("aria-expanded", String(name === "Close search"));
          expect(seen, `${address} ${key} ${i + 1}: ${name}`).toBe(true);
          stops.push(name);
        }
        expect(stops.length, `${address} ${key}`).toBeGreaterThan(1);
        if (key === "Tab" && phone(page)) expect(stops[0]).toBe("Close search");
      }
    }
  });

  test(`shutting the search with a key goes back to its field, and an option can still be pressed${look}`, async ({ page }) => {
    await page.route(/openfreemap/, (route) => route.abort());
    await page.goto(`${site}/?in=tuscany-it`);
    const field = page.getByRole("combobox");
    const shut = async () => { await expect(field).toHaveAttribute("aria-expanded", "false"); await expect(field).toBeFocused(); };
    await field.click();
    await page.keyboard.press("Escape");
    await shut();
    await page.keyboard.type("maui");
    await expect(page.getByRole("option").first()).toBeVisible();
    const close = page.getByRole("button", { name: "Close search" });
    await close.focus();
    await page.keyboard.press("Escape");
    await shut();
    await page.keyboard.type("maui");
    await close.focus();
    await page.keyboard.press("Enter");
    await shut();
    // Also when the page itself has the focus.
    await page.keyboard.type("maui");
    await expect(page.getByRole("option").first()).toBeVisible();
    await field.evaluate((el) => (el as HTMLElement).blur());
    await page.keyboard.press("Escape");
    await shut();
    // From the list a hotel opens with Enter, and Escape goes back to its row.
    const row = list(page).getByRole("button", { name: "AC Hotel Firenze" });
    await row.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("region", { name: "AC Hotel Firenze" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(row).toBeFocused();
    await field.click();
    await page.keyboard.type("maui");
    await page.getByRole("option").first().click();
    await expect(title(page)).toHaveText("24 hotels in Maui");
    await expect(field).toHaveAttribute("aria-expanded", "false");
  });
}

test("a search takes the place of what is on show, and Back returns to it", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  await look(page, "cabo");
  await page.getByRole("option").first().click();
  await expect(title(page)).toHaveText("33 hotels in Los Cabos");
  await expect(page.getByRole("group", { name: "Your places" })).toHaveCount(0);
  await expect(page.locator(".pin").first()).toBeInViewport();
  await page.goBack();
  await expect(title(page)).toHaveText("36 hotels in Tuscany");
  await expect(pinOf(page, /^La Roqqa/)).toBeInViewport();
});

test("another place gets a tab, and Back takes the last one away", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  await page.getByRole("button", { name: "Add another place" }).click();
  await expect(page.getByRole("combobox")).toBeFocused();
  await page.keyboard.type("cabo");
  await page.getByRole("option").first().click();
  const tabs = page.getByRole("group", { name: "Your places" });
  await expect(tabs.locator("[aria-pressed]")).toHaveText(["Tuscany 36", "Los Cabos 33"]);
  await expect(tabs.getByRole("button", { name: /^Los Cabos/ })).toHaveAttribute("aria-pressed", "true");
  await tabs.getByRole("button", { name: /^Tuscany/ }).click();
  await expect(list(page).getByText("AC Hotel Firenze")).toBeVisible();
  await expect(pinOf(page, /^La Roqqa/)).toBeInViewport();
  await page.goBack();
  await expect(tabs).toHaveCount(0);
  await expect(list(page).getByText("AC Hotel Firenze")).toBeVisible();
});

test("a place can be taken away again", async ({ page }) => {
  await page.goto("/?in=tuscany-it~maui-us-hi");
  await page.getByRole("button", { name: "Remove Tuscany" }).click();
  await expect(title(page)).toHaveText("24 hotels in Maui");
  await expect(page).toHaveURL(/\?in=maui-us-hi$/);
});

test("the programs and brands filter, search and count", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  await expect(programs(page).getByRole("button", { name: /^Rosewood/ })).toContainText("1");
  // Only programs that have a hotel here are offered.
  await expect(programs(page).getByRole("button", { name: /^IHG/ })).toHaveCount(0);
  const marriott = programs(page).getByRole("button", { name: /^Marriott/ });
  await marriott.click();
  await expect(marriott).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".title")).toContainText("Showing 11");
  await expect(list(page).getByRole("heading", { name: /^Hilton/ })).toHaveCount(0);

  const brands = page.getByRole("group", { name: "Brands" });
  await brands.getByRole("button", { name: /^All \d+ brands$/ }).click();
  const menu = page.getByRole("dialog");
  // Only brands of the picked program are offered.
  await expect(menu.getByRole("heading", { name: "Hilton" })).toHaveCount(0);
  await menu.getByRole("textbox").fill("autog");
  await expect(menu.getByRole("checkbox")).toHaveCount(1);
  await menu.getByRole("checkbox").click();
  await expect(menu.getByRole("button", { name: /^Show \d+ hotels?$/ })).toBeVisible();
  await menu.getByRole("textbox").fill("nothing like it");
  await expect(menu.getByText("Nothing here called")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(page).toHaveURL(/chain=marriott&brand=marriott\/Autograph/);
  // The picked brand is a chip now, whatever its place in the menu.
  await expect(brands.getByRole("button", { name: /^Autograph/ })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Show all", exact: true }).click();
  await expect(page.locator(".title")).not.toContainText("Showing");
  await expect(title(page)).toHaveText(/^36 hotels/);
});

test("filtering leaves the map where it is, with the pins that are left", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  const pin = pinOf(page, /^La Roqqa/);
  await expect(pin).toBeInViewport();
  const before = await pin.boundingBox();
  await programs(page).getByRole("button", { name: /^Hilton/ }).click();
  await expect(pinOf(page, /^AC Hotel Pisa/)).toHaveCount(0);
  expect(await pin.boundingBox()).toEqual(before);
});

test("filters that leave nothing offer a way out", async ({ page }) => {
  await page.goto("/?in=napa-valley~tuscany-it&chain=rosewood");
  await expect(page.getByText("No Rosewood hotels in Napa Valley.")).toBeVisible();
  await page.getByRole("button", { name: "See 1 in Tuscany" }).click();
  await expect(list(page).locator(".row")).toHaveCount(1);
  await page.getByRole("button", { name: /^Napa Valley/ }).click();
  await page.getByRole("button", { name: "Show all 15 hotels" }).click();
  await expect(title(page)).toHaveText(/^15 hotels/);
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
  await expect(page.locator(".pin.lit")).toBeInViewport();
  await card.getByRole("button", { name: "Close" }).click();
  await expect(card).toHaveCount(0);
  await expect(page).toHaveURL(/\?in=tuscany-it$/);
});

test("the card steps through the list, and leads to the hotels nearest to it", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  await list(page).getByRole("button", { name: "AC Hotel Firenze" }).click();
  await expect(page.locator(".card")).toContainText("1 of 36");
  await page.getByRole("button", { name: "Next hotel" }).click();
  await expect(page.getByRole("region", { name: "AC Hotel Pisa" })).toContainText("2 of 36");
  await page.getByRole("button", { name: "Previous hotel" }).click();
  await page.getByRole("button", { name: "Previous hotel" }).click();
  await expect(page.locator(".card")).toContainText("36 of 36");
  const near = page.locator(".card .row").first();
  const name = await near.locator("b").innerText();
  await near.click();
  await expect(page.locator(".card h2")).toHaveText(name);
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
  await expect(page.locator(".pin").first()).toBeVisible();
});

/** The part of a start screen that shows only the globe. Without the cities' names: which ones find room can differ from one visit to the next. */
const globe = (page: Page) => {
  const { width, height } = page.viewportSize()!;
  return page.screenshot({ style: ".maplibregl-marker { visibility: hidden !important; }", clip: phone(page) ? { x: 0, y: height * 0.55, width, height: height * 0.2 } : { x: width / 2, y: 100, width: width / 2, height: height - 220 } });
};
/** Whether it looks as it does on a page that nobody touched. What is drawn on it comes a little later, on both. */
async function sameGlobe(page: Page, address: string): Promise<void> {
  await page.waitForTimeout(1500);
  const touched = await globe(page);
  await page.goto("about:blank");
  await page.goto(address);
  await expect(async () => expect((await globe(page)).equals(touched)).toBe(true)).toPass({ timeout: 10_000 });
}

for (const [side, address] of [["Hotels", "/"], ["Flights", "/?fly"], ["Trains", "/?train"]] as const) test(`nothing moves or zooms the globe of the ${side} start`, async ({ page, browserName, isMobile }) => {
  test.skip(browserName === "webkit" && isMobile, "Playwright has no mouse wheel there");
  await page.goto(address);
  await expect(page.locator(".ground.here canvas")).toBeVisible();
  const { width, height } = page.viewportSize()!;
  for (const [x, y] of [[0.75, 0.62], [0.5, 0.06], [0.97, 0.7]] as const) {
    await page.mouse.move(width * x, height * y);
    await page.mouse.wheel(0, 600);
    await page.mouse.down();
    await page.mouse.move(width * x - 40, height * y + 30, { steps: 4 });
    await page.mouse.up();
  }
  await page.mouse.move(5, 5);
  await sameGlobe(page, address);
});

test("a map still zooming when someone goes back leaves the globe alone, and can be zoomed again after", async ({ page, browserName, isMobile }) => {
  test.skip(browserName === "webkit" && isMobile, "Playwright has no mouse wheel there");
  await page.goto(HOME);
  await page.getByRole("button", { name: /^Tuscany/ }).click();
  await expect(title(page)).toHaveText("36 hotels in Tuscany");
  await expect(page.locator(".pin").first()).toBeVisible();
  const [x, y] = phone(page) ? [60, 330] : [900, 700];
  await page.mouse.move(x!, y!);
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 500);
  await page.evaluate(() => history.back());
  await expect(page.getByRole("heading", { name: "Where are you headed?" })).toBeVisible();
  await page.mouse.move(5, 5);
  await sameGlobe(page, HOME);
  await page.getByRole("button", { name: /^Tuscany/ }).click();
  await expect(page.locator(".pin").first()).toBeVisible();
  await page.mouse.move(x!, y!);
  for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 500); await page.waitForTimeout(80); }
  await expect(title(page)).not.toHaveText("36 hotels in Tuscany");
});

test("the words of the start screens keep apart on a laptop", async ({ page }) => {
  test.skip(phone(page));
  for (const address of ["/", "/?fly", "/?train"]) for (const [width, height] of [[1280, 720], [1366, 620], [1100, 820], [1024, 560], [760, 700], [760, 900]] as const) {
    if (UPRIGHT && height > width) continue;
    await page.setViewportSize({ width, height });
    await page.goto(address);
    await expect(page.locator(".tries button").first()).toBeVisible();
    const [logo, top, bottom, notes, end] = await page.evaluate(() => { const at = (name: string) => document.querySelector(name)!.getBoundingClientRect(); return [at(".word").bottom, at(".hero h1").top, at(".tries").bottom, at(".foots").top, at(".foots").bottom]; });
    expect([logo! <= top!, bottom! <= notes!, end! <= height], `${address} at ${width}x${height}`).toEqual([true, true, true]);
    // Someone who goes through the examples with Tab sees each of them whole.
    const cut = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".tries button")].filter((b) => { b.focus(); const at = b.getBoundingClientRect(), row = b.parentElement!.getBoundingClientRect(); return at.left < row.left || at.right > row.right; }).length);
    expect(cut, `examples cut off at ${address}, ${width}x${height}`).toBe(0);
  }
});

test("a click on the end of an example that is cut off opens it", async ({ page }) => {
  test.skip(phone(page));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/?train");
  await expect(page.locator(".tries button").first()).toBeVisible();
  const spot = await page.evaluate(() => {
    const row = document.querySelector(".tries")!.getBoundingClientRect();
    const at = [...document.querySelectorAll(".tries button")].map((b) => b.getBoundingClientRect()).find((b) => b.left < row.right && b.right > row.right);
    return at && { x: (at.left + row.right) / 2, y: at.top + at.height / 2 };
  });
  expect(spot, "an example that is cut off").toBeTruthy();
  await page.mouse.move(spot!.x, spot!.y);
  await page.mouse.down();
  await page.waitForTimeout(150);
  await page.mouse.up();
  await expect(page.locator(".tries")).toHaveCount(0);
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

test("the start screen keeps quiet about a map that doesn't come", async ({ page }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await page.goto(HOME);
  await page.waitForTimeout(500);
  await expect(page.getByText(/isn't loading/)).toHaveCount(0);
  await page.getByRole("button", { name: /^Tuscany/ }).click();
  await expect(list(page).getByText("AC Hotel Firenze")).toBeVisible();
});

test("pins whose code didn't arrive can be tried again", async ({ page }) => {
  await mapWorks(page);
  let broken = true;
  await page.route(/\/assets\/map-[^/]*\.js/, (route) => (broken ? route.abort() : route.continue()));
  await page.goto("/?in=tuscany-it");
  await expect(page.getByText("The map isn't loading.")).toBeVisible();
  await expect(list(page).getByText("AC Hotel Firenze")).toBeVisible();
  broken = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".pin").first()).toBeVisible();
  await expect(page.getByText("The map isn't loading.")).toHaveCount(0);
});

test("hovering a row marks its pin, and hovering a pin marks its row", async ({ page }) => {
  test.skip(phone(page), "phones have no hover");
  await page.goto("/?in=tuscany-it");
  await expect(page.locator(".pin").first()).toBeVisible();
  const row = list(page).getByRole("button", { name: "Chapter Chianti" });
  await row.hover();
  const lit = page.locator(".pin.lit");
  await expect(lit).toHaveCount(1);
  await expect(lit).toHaveAttribute("data-tip", "Chapter Chianti");
  await title(page).hover();
  await expect(lit).toHaveCount(0);
  await pinOf(page, /^Chapter Chianti/).hover();
  await expect(row).toHaveClass(/hot/);
  await expect(lit).toHaveAttribute("data-tip", "Chapter Chianti");
  // A numbered pin says how many it holds.
  await page.locator(".pin.many").first().hover();
  await expect(row).not.toHaveClass(/hot/);
  await expect(page.locator(".pin[data-tip]")).toHaveAttribute("data-tip", /^\d+ hotels$/);
});

test("pins open hotels, small groups open as lists, and big ones zoom in with the list", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  await expect(page.locator(".pin").first()).toBeVisible();
  const most = await biggest(page);
  expect(most).toBeGreaterThan(8);
  await page.locator(".pin.many", { hasText: String(most) }).click();
  await expect.poll(() => biggest(page)).toBeLessThan(most);
  await expect(title(page)).toHaveText(/^\d+ hotels in view$/);
  const small = page.locator(".pin.many").filter({ hasText: /^[2-8]$/ }).first();
  await small.dispatchEvent("click");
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
  await page.locator(".panel").getByRole("button", { name: "Try again" }).click();
  await expect(list(page).getByText("AC Hotel Firenze")).toBeVisible();
  await expect(page.locator(".pin").first()).toBeInViewport();
});

test("a link to a place that is gone lands on the start screen and says why", async ({ page }) => {
  await page.goto("/?in=atlantis");
  await expect(page.getByText("That place isn't on the map any more.")).toBeVisible();
});

test("the credits the sources ask for are on the site", async ({ page }) => {
  await page.goto(HOME);
  await page.getByRole("button", { name: "About and credits" }).click();
  const about = page.getByRole("dialog");
  for (const credit of ["OpenStreetMap contributors", "Overture Maps Foundation", "Foursquare Labs", "OpenFreeMap", "OpenMapTiles", "All The Places", "Land Information New Zealand"]) await expect(about.getByText(credit).first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(about).toHaveCount(0);
});

test("the support page opens from the credits, and says how to reach us", async ({ page }) => {
  await page.goto(HOME);
  await page.getByRole("button", { name: "About and credits" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Support" }).click();
  await expect(page).toHaveURL("/support");
  await expect(page.getByRole("heading", { level: 1, name: "Support" })).toBeVisible();
  await expect(page.getByRole("link", { name: "pinpoints@ethanasm.me" })).toHaveAttribute("href", "mailto:pinpoints@ethanasm.me");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole("link", { name: "Open Pinpoints" }).click();
  await expect(page.getByRole("heading", { name: /^Where (are you headed|can you go)\?$/ })).toBeVisible();
});

for (const [link, path] of [["Privacy policy", "/privacy"], ["Terms", "/terms"]] as const) {
  test(`${path} opens from the start screen, and shows only a name and an email address`, async ({ page }) => {
    await page.goto(HOME);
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

test("on a phone the list slides over the map and back, and nothing scrolls sideways", async ({ page }) => {
  test.skip(!phone(page), "wide screens show both");
  await page.goto("/?in=tuscany-it~los-cabos-mx-bcs");
  const panel = page.locator(".panel");
  const height = async () => (await panel.boundingBox())!.height;
  await expect(page.locator(".pin").first()).toBeInViewport();
  const before = await height();
  await page.getByRole("button", { name: "Show more of the list" }).click();
  await expect.poll(height).toBeGreaterThan(before + 200);
  // The map keeps up with a place picked while it was covered.
  await page.getByRole("button", { name: /^Los Cabos/ }).click();
  await page.getByRole("button", { name: "Show the map" }).click();
  await expect.poll(height).toBe(before);
  await expect(page.locator(".pin").first()).toBeInViewport();
  // Pulled down, it leaves the title.
  const grip = (await page.locator(".panel .grab").boundingBox())!;
  await page.mouse.move(195, grip.y + 13);
  await page.mouse.down();
  await page.mouse.move(195, grip.y + 200, { steps: 5 });
  await page.mouse.up();
  await expect.poll(height).toBeLessThan(before - 100);
  await expect(title(page)).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("on a phone a hotel's card takes the list's place", async ({ page }) => {
  test.skip(!phone(page), "wide screens show both");
  await page.goto("/?in=tuscany-it");
  await list(page).getByRole("button", { name: "AC Hotel Pisa" }).click();
  await expect(page.locator(".panel")).toBeHidden();
  await expect(page.locator(".pin.lit")).toBeInViewport();
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.locator(".panel")).toBeVisible();
});

test("typing before the list of places arrives is kept", async ({ page }) => {
  let arrive = () => {};
  const held = new Promise<void>((done) => (arrive = done));
  await page.route("**/data/*/places.json", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(HOME);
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
  await page.goto(HOME);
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
  // A phone's pins stand closer together, and this one is alone on both.
  const pin = pinOf(page, /^La Roqqa/);
  await pin.click();
  await pin.click();
  await page.keyboard.press("Escape");
  await list(page).getByRole("button", { name: "AC Hotel Firenze" }).click();
  // Off the card that opens under the pointer, where it would light up a hotel close by.
  await page.mouse.move(2, 2);
  await expect(page.locator(".pin.lit")).toHaveAttribute("data-tip", "AC Hotel Firenze");
  // Its own pin, which it only gets once the map has moved in.
  await expect(page.locator(".pin.lit:not(.many)")).toHaveCount(1);
});

/** How many pins, counting the picked one alone when asked, are under the panel, the search box, the tabs or the credits, or off the page. */
const covered = (page: Page, pins = ".pin") => page.evaluate((pins) => {
  const over = [...document.querySelectorAll(".panel, .card, .mtop .box, .nav, .maplibregl-ctrl-attrib")].map((e) => e.getBoundingClientRect()).filter((r) => r.width);
  return [...document.querySelectorAll(pins)].filter((pin) => {
    const dot = pin.querySelector(".dot")!.getBoundingClientRect();
    return dot.left < 0 || dot.top < 0 || dot.right > innerWidth || dot.bottom > innerHeight || over.some((r) => dot.left < r.right && dot.right > r.left && dot.top < r.bottom && dot.bottom > r.top);
  }).map((pin) => pin.getAttribute("aria-label"));
}, pins);
const credit = (page: Page) => page.locator(".maplibregl-ctrl-attrib").getByRole("link", { name: "OpenStreetMap" });

for (const [width, height] of [[320, 568], [360, 640], [375, 553], [390, 664], [390, 844], [667, 375], [844, 390], [1024, 768], [1280, 800]] as const) {
  test(`every pin of a place is in the open at ${width}x${height}, and so are the credits`, async ({ page }) => {
    test.skip(phone(page) !== width < 1000, "the other kind of screen");
    await mapWorks(page);
    await page.setViewportSize({ width, height });
    for (const place of ["tuscany-it", "los-cabos-mx-bcs", "napa-valley"]) {
      await page.goto(`/?in=${place}`);
      await expect(page.locator(".pin").first()).toBeInViewport();
      await expect(credit(page)).toBeInViewport({ ratio: 1 });
      expect(await covered(page)).toEqual([]);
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
  await expect(credit(page)).toBeInViewport({ ratio: 1 });
  expect((await page.locator(".maplibregl-ctrl-attrib").boundingBox())!.height).toBeGreaterThan(34);
  expect(await covered(page)).toEqual([]);
});

test("the place stays whole when a phone turns, or its browser takes some of the height", async ({ page }) => {
  test.skip(!phone(page), "phones only");
  await mapWorks(page);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/?in=tuscany-it");
  await expect(credit(page)).toBeVisible();
  for (const size of [{ width: 844, height: 340 }, { width: 390, height: 664 }, { width: 390, height: 740 }]) {
    await page.setViewportSize(size);
    await expect.poll(() => covered(page)).toEqual([]);
  }
  // Once the person has moved the map, it stays where they put it.
  await drag(page, 0, -60);
  await expect(title(page)).toHaveText(/in view$/);
  const at = async () => (await page.locator(".pin.many").first().boundingBox())!.x;
  const before = await at();
  await page.setViewportSize({ width: 390, height: 700 });
  await page.waitForTimeout(500);
  expect(Math.abs((await at()) - before)).toBeLessThan(3);
});

for (const [width, height] of [[360, 640], [375, 667], [360, 740], [844, 390], [768, 1024], [1280, 720]] as const) {
  test(`hotels opened from the list at ${width}x${height} show clear of everything`, async ({ page }) => {
    test.skip(phone(page) !== (width < 700 || height < 500), "the other kind of screen");
    await mapWorks(page);
    await page.setViewportSize({ width, height });
    await page.goto("/?in=tuscany-it");
    await expect(credit(page)).toBeVisible();
    // The last one is among others under a numbered pin.
    for (const id of ["hilton", "marriott", "marriott:flrwh"]) {
      await page.locator(`[data-hotel^="${id}"]`).last().click();
      await expect(page.locator(".pin.lit")).toHaveCount(1);
      await expect.poll(() => covered(page, ".pin.lit"), { message: id }).toEqual([]);
      await page.getByRole("button", { name: "Close" }).click();
    }
  });
}

test("a phone on its side keeps everything clear of its camera and corners", async ({ page, browserName }) => {
  test.skip(!phone(page) || browserName !== "chromium", "only Chromium can pretend to have a camera there");
  const [width, height, inset] = [874, 330, 62];
  await page.setViewportSize({ width, height });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { left: inset, right: inset, bottom: 20 } });
  /** What there is to read or tap, that isn't all between the two edges. */
  const hidden = (within: string) => page.locator(within).evaluateAll((all, [from, to]) => all.filter((el) => {
    const { left, right, width } = el.getBoundingClientRect();
    // A row of chips that slides is cut off by its own edge.
    return width && !el.closest(".chips, .tries") && (left < from! || right > to!);
  }).map((el) => el.className || el.textContent), [inset, width - inset]);
  await page.goto(HOME);
  await expect(page.locator(".tries button")).toHaveCount(5);
  expect(await hidden(".start :is(h1, p, button, .box, .tries), .maplibregl-ctrl-attrib")).toEqual([]);
  for (const place of ["tuscany-it", "maui-us-hi"]) {
    await page.goto(`/?in=${place}`);
    await expect(page.locator(".pin").first()).toBeVisible();
    expect(await hidden(".pin .dot, .panel, .tools button, .maplibregl-ctrl-attrib")).toEqual([]);
  }
  // The map itself still reaches the edge.
  const map = (await page.locator(".map").boundingBox())!;
  expect(map.x + map.width).toBe(width);
  await page.goto("/?in=tuscany-it&chain=marriott");
  await page.getByRole("button", { name: /^All \d+ brands$/ }).click();
  expect(await hidden("dialog")).toEqual([]);
  // Which would bring up the keyboard, over the choices.
  await expect(page.locator("dialog input")).not.toBeFocused();
  await page.keyboard.press("Escape");
  // The pin is beside the card, also when a link opens it.
  await list(page).locator(".row").first().click();
  for (const again of [false, true]) {
    if (again) await page.reload();
    await expect(page.locator(".pin.lit.on")).toHaveCount(1);
    expect(await hidden(".card")).toEqual([]);
    await expect.poll(() => covered(page, ".pin.lit")).toEqual([]);
  }
});

test("a resize leaves the map on a group opened after a hotel", async ({ page }) => {
  await mapWorks(page);
  await page.goto("/?in=tuscany-it");
  await pinOf(page, /^La Roqqa/).click();
  await expect(page.locator(".pin.lit")).toHaveCount(1);
  await page.locator(".pin.many", { hasText: String(await biggest(page)) }).dispatchEvent("click"); // a phone's card can be over it
  // The hotel is far from the group, and stays off the map.
  await expect(page.locator(".pin.lit")).toHaveCount(0);
  const { width, height } = page.viewportSize()!;
  await page.setViewportSize({ width, height: height - 60 });
  await page.waitForTimeout(500);
  await expect(page.locator(".pin.lit")).toHaveCount(0);
});

test("an open hotel's name on the map keeps out from under the list and the card", async ({ page }) => {
  test.skip(phone(page) || UPRIGHT, "phones have the whole width, and in the new look so has a tablet held upright");
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/?in=tuscany-it");
  await list(page).getByRole("button", { name: "Four Points by Sheraton Siena" }).click();
  const pin = page.locator(".pin.lit");
  await expect(pin).toHaveCount(1);
  await expect.poll(() => pin.evaluate((pin) => {
    const name = getComputedStyle(pin, "::after");
    const box = pin.getBoundingClientRect();
    const middle = box.left + parseFloat(name.left);
    const half = parseFloat(name.width) / 2;
    return middle - half >= document.querySelector(".panel")!.getBoundingClientRect().right && middle + half <= document.querySelector(".card")!.getBoundingClientRect().left;
  })).toBe(true);
});

test("a page pushed off to the side comes back, but a zoomed one stays put", async ({ page }) => {
  await page.goto(HOME);
  await expect(page.locator(".tries button")).toHaveCount(5);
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
  await page.goto(HOME);
  await page.getByRole("button", { name: "About and credits" }).click();
  const behind = (what: "backgroundColor" | "backgroundImage") => page.locator("dialog").evaluate((el, what) => getComputedStyle(el, "::backdrop")[what as "backgroundColor"], what);
  expect(await behind("backgroundColor")).toBe("rgba(0, 0, 0, 0)");
  expect(await behind("backgroundImage")).toContain("0.5");
});

test("a map with no room shows its place once it has some", async ({ page }) => {
  await page.addInitScript(() => document.addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.id = "squeeze";
    style.textContent = ".map { right: auto !important; width: 60px }";
    document.head.append(style);
  }));
  await page.goto("/?in=tuscany-it");
  await expect(page.locator(".pin").first()).toBeAttached();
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

test("the list follows a map that is moved by hand, and there is a way back", async ({ page, browserName, isMobile }) => {
  test.skip(browserName === "webkit" && isMobile, "Playwright has no mouse wheel there");
  await page.goto("/?in=tuscany-it~maui-us-hi&at=maui-us-hi");
  await expect(title(page)).toHaveText("24 hotels in Maui");
  await expect(page.locator(".pin").first()).toBeVisible();
  const back = page.getByRole("button", { name: "Back to Maui" });
  await expect(back).toHaveCount(0);
  // Until Hawaii Island is in view too. Where less of the map is open it starts from further out, and the list would pause.
  const there = () => list(page).getByText("Fairmont Orchid").waitFor({ timeout: 1000 }).then(() => true, () => false);
  for (let i = 0; i < 3; i++) { await zoomOut(page); if (await there()) break; }
  await expect(title(page)).toHaveText(/^\d+ hotels in view$/);
  await expect(list(page).getByText("Fairmont Orchid")).toBeVisible();
  await expect(page).toHaveURL(/in=tuscany-it~@-[\d.]+,[\d.]+,-[\d.]+,[\d.]+&at=@/);
  // The place keeps its tab.
  const tabs = page.getByRole("group", { name: "Your places" }).locator("[aria-pressed]");
  await expect(tabs).toHaveText(["Tuscany 36", "Maui 24"]);
  await back.click();
  await expect(title(page)).toHaveText("24 hotels in Maui");
  await expect(back).toHaveCount(0);
  await expect(page.locator(".pin").first()).toBeInViewport();
  await expect(page).toHaveURL(/\?in=tuscany-it~maui-us-hi&at=maui-us-hi$/);
});

test("a link to a part of the map brings back the same list", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  await expect(pinOf(page, /^La Roqqa/)).toBeInViewport();
  await drag(page, 40, 60);
  await expect(title(page)).toHaveText(/^\d+ hotels in view$/);
  const count = await title(page).innerText();
  await page.reload();
  await expect(title(page)).toHaveText(count);
  await page.waitForTimeout(600);
  await expect(title(page)).toHaveText(count);
});

test("a place picked while the list follows the map is shown whole", async ({ page }) => {
  await page.goto("/?in=tuscany-it~maui-us-hi");
  await expect(pinOf(page, /^La Roqqa/)).toBeInViewport();
  await drag(page, 40, 60);
  await expect(title(page)).toHaveText(/in view$/);
  await page.getByRole("button", { name: /^Maui/ }).click();
  await expect(title(page)).toHaveText("24 hotels in Maui");
  // The one that was left is still there, and not a part of the map.
  await page.getByRole("button", { name: /^Tuscany/ }).click();
  await expect(title(page)).toHaveText("36 hotels in Tuscany");
  await expect(pinOf(page, /^La Roqqa/)).toBeInViewport();
});

test("an open hotel stays open when the map is moved off it", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  await list(page).getByRole("button", { name: "AC Hotel Pisa" }).click();
  const card = page.getByRole("region", { name: "AC Hotel Pisa" });
  await expect(page.locator(".pin.lit")).toBeInViewport();
  await expect(page).toHaveURL(/\?in=tuscany-it&hotel=/);
  const before = (await page.locator(".pin.lit").boundingBox())!;
  await drag(page, 0, 60);
  await expect(page).toHaveURL(/\?in=@.*&hotel=/);
  await expect(card).toBeVisible();
  // And the map stays where it was put.
  expect((await page.locator(".pin.lit").boundingBox())!.y - before.y).toBeGreaterThan(30);
  for (let i = 0; i < 3; i++) await drag(page, 0, 110);
  await page.waitForTimeout(500);
  await expect(card).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  await expect(page).not.toHaveURL(/hotel=/);
});

test("too much of the world asks for a closer look, and an empty area says so", async ({ page, browserName, isMobile }) => {
  test.skip(browserName === "webkit" && isMobile, "Playwright has no mouse wheel there");
  await page.goto("/?in=@-40,20,-39,21&chain=hilton");
  await expect(title(page)).toHaveText(/^0 hotels/);
  await expect(page.getByText("None of the ten chains has a hotel in the map area.")).toBeVisible();
  const far = page.getByText("Zoom in to list hotels");
  for (let i = 0; i < 14 && !(await far.isVisible()); i++) await zoomOut(page);
  await expect(far).toBeVisible();
});

test("opening a hotel from far out leaves no advice to zoom in", async ({ page, browserName, isMobile }) => {
  test.skip(browserName === "webkit" && isMobile, "Playwright has no mouse wheel there");
  await page.goto("/?in=tuscany-it");
  await expect(page.locator(".pin").nth(1)).toBeVisible();
  const far = page.getByText("Zoom in to list hotels");
  const [x, y] = phone(page) ? [60, 330] : [900, 500];
  await page.mouse.move(x!, y!);
  for (let i = 0; i < 10; i++) await page.mouse.wheel(0, 1200);
  await expect(far).toBeVisible();
  await expect(title(page)).toHaveText("36 hotels in Tuscany");
  await list(page).locator(".row").first().click();
  await expect(far).toHaveCount(0);
});

test("zooming all the way out from hotels-in-view pauses the left list instead of keeping a stale count", async ({ page, browserName, isMobile }) => {
  test.skip(browserName === "webkit" && isMobile, "Playwright has no mouse wheel there");
  await page.goto("/?in=tuscany-it");
  await expect(pinOf(page, /^La Roqqa/)).toBeInViewport();
  await drag(page, 40, 60);
  await expect(title(page)).toHaveText(/^\d+ hotels in view$/);
  const far = page.getByText("Zoom in to list hotels");
  for (let i = 0; i < 12 && !(await far.isVisible()); i++) await zoomOut(page);
  await expect(far).toBeVisible();
  await expect(title(page)).toHaveText("Zoom in to see hotels");
  await expect(page.locator(".title")).toContainText("The list pauses when zoomed out");
  await expect(list(page).locator(".row")).toHaveCount(0);
  await expect(programs(page)).toHaveCount(0);
  await expect(page.locator(".pin")).toHaveCount(0);
  await page.getByRole("button", { name: "Back to Tuscany" }).click();
  await expect(title(page)).toHaveText("36 hotels in Tuscany");
  await expect(far).toHaveCount(0);
  await expect(list(page).locator(".row").first()).toBeVisible();
});

test("the start screen's search list is opaque and sits above the chips and footer in dark mode", async ({ page }) => {
  test.skip(phone(page), "phones open search full-screen");
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "no-preference" });
  for (const [address, query] of [["/", "Maui"], ["/?train", "california zeph"]] as const) {
    await page.goto(address);
    await page.getByRole("combobox").click();
    await page.keyboard.type(query);
    const drop = page.locator(".drop");
    await expect(drop.getByRole("option").first()).toBeVisible();
    const state = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>(".drop")!;
      const tries = document.querySelector<HTMLElement>(".tries")!.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const top = document.elementFromPoint(Math.max(8, tries.left + tries.width / 2), tries.top + 16);
      return {
        opacity: Number(cs.opacity),
        bg: cs.backgroundColor,
        color: cs.color,
        aboveTries: !!top?.closest(".drop"),
      };
    });
    expect(state.opacity, address).toBe(1);
    expect(state.bg, address).toBe("rgb(255, 255, 255)");
    expect(state.color, address).toBe("rgb(16, 41, 45)");
    expect(state.aboveTries, address).toBe(true);
  }
});

test("floating map controls never overlap the attribution box at narrow desktop widths", async ({ page }) => {
  test.skip(phone(page), "phones put tools at the top");
  await mapWorks(page);
  await page.goto("/?in=tuscany-it");
  await expect(credit(page)).toBeVisible();
  await list(page).getByRole("button", { name: "AC Hotel Firenze" }).click();
  await expect(page.getByRole("region", { name: "AC Hotel Firenze" })).toBeVisible();
  // Any higher, and the narrowest would be a tablet held upright.
  const low = UPRIGHT ? 740 : 900;
  const apart = async (what: string) => {
    for (const width of [768, 790, 900, 1024, 1100, 1440]) {
      await page.setViewportSize({ width, height: low });
      await expect.poll(() => page.evaluate(() => {
        const panel = document.querySelector(".panel")!.getBoundingClientRect();
        const attrib = document.querySelector(".maplibregl-ctrl-attrib")!.getBoundingClientRect();
        const tools = document.querySelector(".tools")!.getBoundingClientRect();
        return attrib.top >= tools.bottom && attrib.left >= panel.right;
      }), { message: `${what}, width=${width}` }).toBe(true);
    }
  };
  await apart("a hotel");
  await page.setViewportSize({ width: 790, height: low });
  // Opened, the credit is wider than the strip of map, so it has to lie over the panel to be read.
  // With one panel there is room for it, and nothing to open.
  if (!UPRIGHT) await page.locator(".maplibregl-ctrl-attrib-button").click();
  await expect(credit(page)).toBeVisible();
  expect(await page.evaluate(() => {
    const box = document.querySelector(".maplibregl-ctrl-attrib")!.getBoundingClientRect();
    return !!document.elementFromPoint(box.left + 4, box.top + box.height / 2)?.closest(".maplibregl-ctrl-attrib");
  })).toBe(true);
  await page.getByRole("button", { name: "Close" }).click();
  await expect(credit(page)).toBeVisible();
  await page.goto("/?fly=SFO~TYO");
  await expect(page.locator(".card")).toBeVisible();
  // It comes with the map. Here it can be closed.
  await expect(page.locator(".maplibregl-ctrl-attrib")).toBeAttached();
  await apart("a flight route");
  // A phone on its side has the credit open from the start, behind the card.
  await page.setViewportSize({ width: 667, height: 375 });
  await page.goto("/?in=tuscany-it");
  await list(page).getByRole("button", { name: "AC Hotel Firenze" }).click();
  await expect(page.getByRole("region", { name: "AC Hotel Firenze" })).toBeVisible();
  await expect(page.locator(".maplibregl-ctrl-attrib.maplibregl-compact-show")).toBeVisible();
  expect(await page.evaluate((onePanel) => {
    const card = document.querySelector(".card")!.getBoundingClientRect();
    const credit = document.querySelector(".maplibregl-ctrl-attrib")!.getBoundingClientRect();
    // The one panel of the new look leaves it its own room.
    if (onePanel) return credit.left >= card.right;
    const [x, y] = [Math.max(card.left, credit.left) + 6, Math.min(card.bottom, credit.bottom) - 6];
    return credit.top < card.bottom && !!document.elementFromPoint(x, y)?.closest(".card");
  }, UPRIGHT)).toBe(true);
});

test("pins carry their chain's color, and the list is the key", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  const swatch = list(page).getByRole("button", { name: "La Roqqa" }).locator(".swatch");
  const paint = (el: Element) => getComputedStyle(el).backgroundColor;
  expect(await pinOf(page, /^La Roqqa/).locator(".dot").evaluate(paint)).toBe(await swatch.evaluate(paint));
});

test("an area opened on another shape of screen lists the rest too", async ({ page }) => {
  // A tall sliver, which leaves most of any screen unlisted.
  await page.goto("/?in=@11.2,43.0,11.3,44.0");
  await expect(title(page)).toHaveText(/^\d+ hotels in view$/);
  await expect(list(page).getByText("Chapter Chianti")).toBeVisible();
});

test("opening a hotel keeps the place's list", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  await expect(page.locator(".pin").nth(1)).toBeVisible();
  await list(page).getByRole("button", { name: "Renaissance Tuscany" }).click();
  await expect(page.locator(".pin.lit")).toBeVisible();
  await page.waitForTimeout(900);
  await expect(page).toHaveURL(/\?in=tuscany-it&hotel=/);
  await page.keyboard.press("Escape");
  await expect(title(page)).toHaveText("36 hotels in Tuscany");
});

test("light and dark follow the computer, can be switched, and persist across reloads", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/?in=tuscany-it");
  const theme = page.locator("html");
  await expect(theme).toHaveAttribute("data-theme", "dark");
  await expect(page.locator(".shell")).toHaveAttribute("data-ground", "dark");
  await expect(page.locator(".pin").first()).toBeVisible();
  await page.getByRole("button", { name: "Light colors" }).click();
  await expect(theme).toHaveAttribute("data-theme", "light");
  await expect(page.locator(".shell")).toHaveAttribute("data-ground", "light");
  await expect(page.getByRole("button", { name: "Dark colors" })).toBeVisible();
  await expect(page.locator(".pin").first()).toBeVisible();
  // Reloading keeps light mode (and applies data-theme before the app bundle executes).
  await page.reload();
  await expect(theme).toHaveAttribute("data-theme", "light");
  await expect(page.locator(".shell")).toHaveAttribute("data-ground", "light");
  await expect(page.getByRole("button", { name: "Dark colors" })).toBeVisible();
  // Opening another map URL directly also stays in light mode.
  await page.goto("/?in=maui-us-hi");
  await expect(theme).toHaveAttribute("data-theme", "light");
  await expect(page.locator(".shell")).toHaveAttribute("data-ground", "light");
  // Pre-first-paint head script sets data-theme even before the JS bundle loads.
  await page.route(/\/assets\/index-[^/]*\.js$/, (route) => route.abort());
  await page.goto("/?in=tuscany-it");
  await expect(theme).toHaveAttribute("data-theme", "light");
  await page.unroute(/\/assets\/index-[^/]*\.js$/);
  // Switching back to dark persists across reload too.
  await page.goto("/?in=tuscany-it");
  await page.getByRole("button", { name: "Dark colors" }).click();
  await expect(theme).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(theme).toHaveAttribute("data-theme", "dark");
  await expect(page.locator(".shell")).toHaveAttribute("data-ground", "dark");
  await expect(page.getByRole("button", { name: "Light colors" })).toBeVisible();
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
  await expect(card.getByRole("link")).toHaveText([...(UPRIGHT ? ["Directions"] : []), "Website"]);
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

test("Google's photo leads on a wide screen, and never pushes the hotel's name off a phone", async ({ page }) => {
  await googleWorks(page, "found");
  await page.goto("/?in=tuscany-it");
  await list(page).getByRole("button", { name: "AC Hotel Firenze" }).click();
  const card = page.getByRole("region", { name: "AC Hotel Firenze" });
  await expect(card).toContainText("4.6 stars");
  await expect(card.getByRole("heading", { level: 2 })).toBeInViewport();
  const [panel, name] = [(await card.locator(".google").boundingBox())!, (await card.getByRole("heading", { level: 2 }).boundingBox())!];
  expect(panel.y < name.y).toBe(!phone(page));
  // Nothing of ours is over it.
  expect(await card.locator(".google").evaluate((el) => { const { left, top, width, height } = el.getBoundingClientRect(); return !!document.elementFromPoint(left + width / 2, top + height / 2)?.closest(".google"); })).toBe(true);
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
  await page.goto(HOME);
  await page.getByRole("button", { name: "About and credits" }).click();
  const about = page.getByRole("dialog", { name: "About Pinpoints" });
  await expect(about.getByRole("link", { name: "Google Maps terms" })).toHaveAttribute("href", "https://maps.google.com/help/terms_maps/");
  await expect(about.getByRole("link", { name: "Google Privacy Policy" })).toHaveAttribute("href", "https://policies.google.com/privacy");
});

test("the search's list ends inside the window, however low the box is", async ({ page }) => {
  for (const height of [900, 640, 390]) {
    await page.setViewportSize({ width: height === 390 ? 844 : 1280, height });
    await page.goto(HOME);
    await page.getByRole("combobox").fill("a");
    const drop = page.locator(".drop");
    await expect(drop.getByRole("option").first()).toBeVisible();
    await expect.poll(() => drop.evaluate((el) => innerHeight - el.getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(0);
    // The other sides' answers come a little later, and make it longer.
    await expect(async () => {
      await drop.getByRole("option").last().scrollIntoViewIfNeeded();
      await expect(drop.getByRole("option").last()).toBeInViewport({ timeout: 300 });
    }).toPass();
  }
});

test("hotels that don't arrive after the map is moved can be asked for again", async ({ page }) => {
  test.skip(phone(page), "one turn of the wheel there goes past what is listed");
  // Mexico and the sea beside it. One step out has California too, which is another file.
  await page.goto("/?in=@-120,17,-100,31");
  await expect(title(page)).toHaveText("33 hotels in view");
  await expect(page.locator(".pin").first()).toBeInViewport();
  let down = true;
  await page.route("**/data/**", (route) => (down ? route.abort() : route.continue()));
  const say = page.getByRole("status").filter({ hasText: "We couldn't load the hotels here." });
  await zoomOut(page);
  await expect(say).toBeVisible();
  // The list is still the one from before.
  await expect(title(page)).toHaveText("33 hotels in view");
  // The whole message is on the open map, also where that is narrow.
  for (const size of [{ width: 667, height: 375 }, { width: 768, height: 1024 }, { width: 1280, height: 800 }]) {
    await page.setViewportSize(size);
    await expect.poll(() => say.evaluate((el) => { const [a, b] = [el.getBoundingClientRect(), el.closest(".over")!.getBoundingClientRect()]; return a.left >= b.left && a.right <= b.right && el.scrollWidth <= el.clientWidth; })).toBe(true);
  }
  down = false;
  await say.getByRole("button", { name: "Try again" }).click();
  await expect(say).toHaveCount(0);
  await expect(title(page)).toHaveText(/^(?!33 )\d+ hotels in view$/);
});

test("trouble with the pins stays on the Hotels side", async ({ page }) => {
  await mapWorks(page);
  await page.route(/\/assets\/map-[^/]*\.js$/, (route) => route.abort());
  await page.goto("/?in=tuscany-it");
  const trouble = page.getByText("The map isn't loading.");
  await expect(trouble).toBeVisible();
  await page.getByRole("button", { name: "Flights", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Where can you fly nonstop?");
  await look(page, "SFO");
  await page.keyboard.press("Enter");
  await expect(title(page)).toHaveText(/nonstop destinations$/);
  await expect(trouble).toHaveCount(0);
});

test("searching for the place on show again puts the focus on its list", async ({ page }) => {
  await page.goto("/?in=tuscany-it");
  await expect(title(page)).toHaveText(/in Tuscany$/);
  await look(page, "tuscany");
  await expect(page.getByRole("option").first()).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(title(page)).toBeFocused();
});

test("other sides are downloaded for the search only once something is typed", async ({ page }) => {
  const got: string[] = [];
  page.on("request", (r) => got.push(r.url()));
  await page.goto(HOME);
  await page.getByRole("combobox").click();
  await page.waitForTimeout(500);
  expect(got.filter((url) => /flights-|trains-/.test(url) && url.includes("/data/"))).toEqual([]);
  await page.keyboard.type("par");
  await expect.poll(() => got.filter((url) => /flights-|trains-/.test(url) && url.includes("/data/")).length).toBeGreaterThan(0);
});

test.describe("with things moving", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });
  test("the globe flies to a place, and from there to another side and back", async ({ page }) => {
    // GitHub's computers draw a moving map slowly.
    test.setTimeout(120_000);
    await mapWorks(page);
    await page.goto(HOME);
    await look(page, "tuscany");
    await expect(page.getByRole("option").first()).toContainText("Tuscany");
    await page.keyboard.press("Enter");
    await expect(pinOf(page, /^La Roqqa/)).toBeInViewport({ timeout: 40_000 });
    await page.getByRole("button", { name: "Flights", exact: true }).click();
    await expect(page.locator(".pin")).toHaveCount(0);
    await look(page, "SFO");
    await page.keyboard.press("Enter");
    await expect(page.locator(".tag.main").first()).toBeInViewport({ timeout: 40_000 });
    await page.getByRole("button", { name: "Hotels", exact: true }).click();
    await expect(pinOf(page, /^La Roqqa/)).toBeInViewport({ timeout: 40_000 });
    await expect(page.locator(".tag")).toHaveCount(0);
  });
});
