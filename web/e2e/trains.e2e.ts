import { expect, test, type Page } from "@playwright/test";

const phone = (page: Page) => page.viewportSize()!.width < 760;

test.beforeEach(async ({ page }) => {
  await page.route("https://tiles.openfreemap.org/**", (route) => route.abort());
  await page.route("https://maps.googleapis.com/**", (route) => route.abort());
  // A Tuesday. The fixed timetables were read on Dec 30, 2026, and say so once they are old.
  await page.clock.setFixedTime("2027-01-05T20:00:00Z");
});

/** Opens the one search and types. */
async function look(page: Page, text: string): Promise<void> {
  await page.getByRole("combobox", { name: "Search hotels, flights and trains" }).click();
  await page.keyboard.type(text);
}
const title = (page: Page) => page.locator(".title h1");
const list = (page: Page) => page.locator(".panel .list");
const card = (page: Page) => page.locator(".card");
const side = (page: Page) => page.locator(phone(page) ? ".nav" : ".tabs");
const bar = (page: Page) => page.getByRole("slider", { name: "Where the train is" });

test("the switch goes between all three sides, and each is where it was left", async ({ page }) => {
  await page.goto("/?in=maui-us-hi");
  await side(page).getByRole("button", { name: "Trains" }).click();
  await expect(page.getByRole("heading", { name: "Where can you go by train?" })).toBeVisible();
  await expect(page).toHaveTitle("Trains · Pinpoints");
  await expect(side(page).getByRole("button", { name: "Trains" })).toBeFocused();
  await side(page).getByRole("button", { name: "Flights" }).click();
  await expect(page.getByRole("heading", { name: "Where can you fly nonstop?" })).toBeVisible();
  await side(page).getByRole("button", { name: "Trains" }).click();
  await page.getByRole("button", { name: /^Paris to Lyon/ }).click();
  await expect(page).toHaveURL("/?train=paris-fr~lyon-fr");
  await side(page).getByRole("button", { name: "Hotels" }).click();
  await expect(title(page)).toContainText("Maui");
  await side(page).getByRole("button", { name: "Trains" }).click();
  await expect(page).toHaveURL("/?train=paris-fr~lyon-fr");
});

test("a route is one search away, and says who runs it, how often and every train of a day", async ({ page }) => {
  await page.goto("/?train");
  await expect(page.getByRole("group", { name: "To start with" }).getByRole("button", { name: /^Amtrak \d+ routes/ })).toBeVisible();
  await look(page, "paris to lyon");
  await expect(page.getByRole("option").first()).toContainText("Paris to Lyon");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/?train=paris-fr~lyon-fr");
  await expect(page).toHaveTitle("Paris to Lyon by train · Pinpoints");
  await expect(card(page).getByRole("heading", { name: "Paris to Lyon", exact: true })).toBeFocused();
  await expect(card(page)).toContainText(/(About )?\d+ direct trains a day/);
  await expect(card(page).getByRole("button", { name: /^TGV INOUI SNCF.*from 1h 5\dm/ }).first()).toBeVisible();
  await expect(card(page).getByRole("heading", { name: /Every train on a Tuesday/ })).toBeVisible();
  const trips = card(page).locator(".trip > button");
  await expect(trips.first()).toContainText(/^\d+:\d\d AM to \d+:\d\d AM/);
  const tuesday = await trips.count();
  await card(page).getByRole("button", { name: "Sunday" }).click();
  await expect(page).toHaveURL("/?train=paris-fr~lyon-fr&day=sun");
  await expect(card(page).getByRole("heading", { name: /Every train on a Sunday/ })).toBeVisible();
  expect(await trips.count()).not.toBe(tuesday);
});

test("a train is found from the Hotels side too, and Back returns there", async ({ page }) => {
  await page.goto("/?in=maui-us-hi");
  await expect(title(page)).toContainText("Maui");
  await look(page, "california zeph");
  await page.getByRole("group", { name: "Trains" }).getByRole("option", { name: /^California Zephyr/ }).click();
  await expect(page).toHaveURL("/?rail=amtrak&line=california-zephyr");
  await expect(title(page)).toHaveText("California Zephyr");
  await page.goBack();
  await expect(title(page)).toContainText("Maui");
  // The same search again goes there again, though that is what Trains was left at.
  await look(page, "california zeph");
  await page.getByRole("group", { name: "Trains" }).getByRole("option", { name: /^California Zephyr/ }).click();
  await expect(title(page)).toHaveText("California Zephyr");
});

test("the railways are only downloaded on the Trains side", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  await page.goto("/");
  await look(page, "paris to lyon");
  await expect(page.getByRole("option", { name: /Paris to Lyon/ }).first()).toBeVisible();
  expect(asked.filter((url) => /\/tracks-\w+\.json$/.test(url))).toEqual([]);
  await page.keyboard.press("Escape");
  if (phone(page)) await page.keyboard.press("Escape");
  await side(page).getByRole("button", { name: "Trains" }).click();
  await expect.poll(() => asked.filter((url) => /\/tracks-\w+\.json$/.test(url)).length).toBe(1);
});

test("a route opens beside its city's list, and shutting it goes back to its row", async ({ page }) => {
  await page.goto("/?train=paris-fr");
  const row = list(page).getByRole("button", { name: /^London Eurostar 2h/ });
  await row.click();
  await expect(page).toHaveURL("/?train=paris-fr~london-gb");
  await expect(card(page).getByRole("heading", { name: "Paris to London", exact: true })).toBeFocused();
  await expect(title(page)).toContainText(/\d+ places by direct train/);
  // The new look has one panel, and the card is in the list's place.
  if (!phone(page) && process.env.PINPOINTS_NEXT !== "1") await expect(row).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("Escape");
  await expect(card(page)).toHaveCount(0);
  await expect(page).toHaveURL("/?train=paris-fr");
  await expect(row).toBeFocused();
  await page.goBack();
  await expect(card(page)).toBeVisible();
  await card(page).getByRole("button", { name: "Swap direction" }).click();
  await expect(page).toHaveURL("/?train=london-gb~paris-fr");
  await expect(card(page).getByRole("heading", { name: "London to Paris", exact: true })).toBeVisible();
});

test("a train opens to every stop, with the time at each", async ({ page }) => {
  await page.goto("/?train=paris-fr~barcelona-es");
  const train = card(page).locator(".trip > button").first();
  await train.click();
  await expect(train).toHaveAttribute("aria-expanded", "true");
  const stops = card(page).locator(".stops li");
  await expect(stops.first()).toContainText("Paris Gare de Lyon");
  await expect(stops.last()).toContainText("Barcelona Sants");
  await expect(stops.filter({ hasText: "Nîmes Pont du Gard" })).toHaveCount(1);
  await expect(stops.filter({ hasText: "Girona" })).toContainText("Get off only");
  await train.click();
  await expect(stops).toHaveCount(0);
});

test("a city groups its places by time, and leads to its stations and to one company", async ({ page }) => {
  await page.goto("/?train=paris-fr");
  await expect(title(page)).toContainText(/\d+ places by direct train/);
  await expect(list(page).getByRole("heading", { name: /^Under 2 hours/ })).toBeVisible();
  await expect(list(page).getByRole("button", { name: /^London Eurostar 2h/ })).toBeVisible();
  await page.getByRole("button", { name: "Stations", exact: true }).click();
  await expect(page).toHaveURL("/?train=paris-fr&by=station");
  await list(page).getByRole("button", { name: /^Nord To London/ }).click();
  await expect(page).toHaveURL("/?train=paris-fr.nord");
  await list(page).getByRole("button", { name: "See every station in Paris" }).click();
  const eurostar = page.getByRole("group", { name: "Filters" }).getByRole("button", { name: /^Eurostar/ });
  await eurostar.click();
  await expect(page).toHaveURL("/?train=paris-fr&rail=eurostar");
  await expect(eurostar).toHaveAttribute("aria-pressed", "true");
  await eurostar.click();
  await expect(page).toHaveURL("/?train=paris-fr");
  await eurostar.click();
  await list(page).getByRole("button", { name: "See all of Eurostar's trains" }).click();
  await expect(page).toHaveURL("/?rail=eurostar");
  await expect(page).toHaveTitle("Eurostar trains · Pinpoints");
});

test("places can be narrowed to those with a hotel chain near the station, and back", async ({ page }) => {
  await page.goto("/?train=paris-fr&chain=hilton");
  // The fixed data has no hotels near these stations.
  await expect(title(page)).toContainText(/^0 of \d+ places have a Hilton you can walk to/);
  await expect(list(page).getByText("None of these places has a Hilton within a mile of the station.")).toBeVisible();
  await page.getByRole("button", { name: "Hilton", exact: true }).click();
  await expect(page.getByRole("radio", { name: /^Hilton/ })).toBeChecked();
  await page.getByRole("radio", { name: "Any hotel chain" }).click();
  await expect(page).toHaveURL("/?train=paris-fr");
  await expect(title(page)).toContainText(/\d+ places by direct train/);
  await expect(page.getByRole("button", { name: "Hotels near the station" })).toBeVisible();
});

test("the hotels around a station stay listed once the map has settled on them", async ({ page }) => {
  // The fixed trains have no hotels by their stations, so this is the address that one in Florence would open.
  const address = "/?in=near:43.776,11.248,1.61";
  await page.goto(address);
  await expect(title(page)).toHaveText(/^[1-9]\d* hotels in the station area$/);
  const said = await title(page).textContent();
  await page.waitForTimeout(3000);
  await expect(title(page)).toHaveText(said!);
  await expect(page).toHaveURL(address);
});

test("a train company lists its routes, and each opens to its line and every stop", async ({ page }) => {
  await page.goto("/?train");
  await look(page, "amtr");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/?rail=amtrak");
  await expect(title(page)).toHaveText("Amtrak");
  await expect(title(page)).toBeFocused();
  await expect(page.locator(".title p")).toHaveText(/^\d+ routes$/);
  await list(page).getByRole("button", { name: /^California Zephyr Chicago to Emeryville/ }).click();
  await expect(page).toHaveURL("/?rail=amtrak&line=california-zephyr");
  await expect(page).toHaveTitle("California Zephyr, Amtrak · Pinpoints");
  const stops = list(page).locator(".stops li");
  await expect(stops.first()).toContainText("Chicago");
  await expect(stops.last()).toContainText("Emeryville");
  await page.getByRole("button", { name: "To Chicago", exact: true }).click();
  await expect(page).toHaveURL("/?rail=amtrak&line=california-zephyr&back");
  await expect(stops.first()).toContainText("Emeryville");
  await stops.getByRole("button", { name: "Denver", exact: true }).click();
  await expect(page).toHaveURL("/?train=denver-us");
  // Trains that people know by name come before the places.
  await expect(list(page).getByRole("heading").first()).toContainText("Trains with a name");
  await expect(list(page).locator(".row").first()).toContainText("California Zephyr");
  await page.getByRole("button", { name: "Routes", exact: true }).click();
  await expect(page).toHaveURL("/?train=denver-us&by=route");
  await list(page).getByRole("button", { name: /^California Zephyr/ }).click();
  await list(page).getByRole("button", { name: "See all of Amtrak's routes" }).click();
  await page.getByRole("button", { name: "Places", exact: true }).click();
  await expect(page).toHaveURL("/?rail=amtrak&by=place");
  await list(page).getByRole("button", { name: /^Denver/ }).click();
  await expect(page).toHaveURL("/?train=denver-us&rail=amtrak");
});

test("a trip can be moved by hand, on the map and in the list together", async ({ page }) => {
  await page.goto("/?rail=amtrak&line=california-zephyr");
  await expect(bar(page)).toHaveAttribute("aria-valuetext", /^At Chicago, /);
  // Someone who asked for less movement isn't offered any.
  await expect(page.getByRole("button", { name: "Play the trip" })).toHaveCount(0);
  const train = page.locator(".train");
  await expect(train).toHaveCount(1);
  const before = await train.boundingBox();
  const now = list(page).locator('.stops [aria-current="step"]');
  await expect(now).toContainText("Chicago");
  // By its bar, from the keyboard.
  await bar(page).focus();
  await page.keyboard.press("ArrowRight");
  await expect(bar(page)).toHaveAttribute("aria-valuetext", /^Chicago to /);
  await page.keyboard.press("End");
  await expect(bar(page)).toHaveAttribute("aria-valuetext", /^Arrived in Emeryville, /);
  await expect(now).toContainText("Emeryville");
  await expect(now).toBeInViewport();
  await expect.poll(async () => (await train.boundingBox())!.x).toBeLessThan(before!.x);
  // And by a tap on the time at a stop.
  await list(page).getByRole("button", { name: "Take the train to Denver" }).click();
  await expect(bar(page)).toHaveAttribute("aria-valuetext", /^At Denver, /);
  await expect(now).toContainText("Denver");
});

test("a trip plays by itself, slowly, and stops when asked", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?rail=amtrak&line=california-zephyr");
  await page.getByRole("button", { name: "Play the trip" }).click();
  const at = async () => Number(await bar(page).inputValue());
  await expect.poll(at).toBeGreaterThan(20);
  await page.getByRole("button", { name: "Pause the trip" }).click();
  const paused = await at();
  // More than two days on the way, and never over in a few seconds.
  expect(paused).toBeLessThan(Number(await bar(page).getAttribute("max")) / 2);
  await page.waitForTimeout(400);
  expect(await at()).toBe(paused);
  await page.getByRole("button", { name: "Play the trip" }).click();
  await expect.poll(at).toBeGreaterThan(paused);
});

test("reducing motion during a trip stops it and keeps the keyboard on the slider", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?rail=amtrak&line=california-zephyr");
  const play = page.getByRole("button", { name: "Play the trip" });
  const slider = bar(page);
  await play.press("Enter");
  await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.getByRole("button", { name: "Pause the trip" })).toHaveCount(0);
  await expect(slider).toBeFocused();
  const paused = Number(await slider.inputValue());
  await page.waitForTimeout(400);
  await expect(slider).toHaveValue(String(paused));
  await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveValue(String(paused + 1));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(play).toBeVisible();
  await expect(slider).toBeFocused();
  await expect(slider).toHaveValue(String(paused + 1));
  // A preference change while paused must not take focus from elsewhere.
  await page.keyboard.press("Tab");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(play).toHaveCount(0);
  await expect(slider).not.toBeFocused();
});

test("an address of a route that has gone says so", async ({ page }) => {
  await page.goto("/?rail=amtrak&line=gone");
  await expect(list(page).getByText("That route isn't in this timetable.")).toBeVisible();
  await expect(list(page).getByRole("button", { name: /^California Zephyr/ })).toBeVisible();
});

test("a route with many trains a day shows the stops of the one picked", async ({ page }) => {
  await page.goto("/?train");
  await look(page, "acela");
  await expect(page.getByRole("option").first()).toContainText("Acela");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/?rail=amtrak&line=acela");
  const first = list(page).locator(".stops li").first();
  const before = await first.textContent();
  await list(page).getByRole("button", { name: "Later train" }).click();
  await expect(first).not.toHaveText(before!);
  await list(page).getByRole("combobox", { name: "Train" }).selectOption({ index: 0 });
  await expect(list(page).getByRole("button", { name: "Earlier train" })).toBeDisabled();
});

test("with no direct train it finds one change that really connects", async ({ page }) => {
  await page.goto("/?train=paris-fr~madrid-es&day=tue");
  await expect(card(page)).toContainText("No direct train that we have");
  await expect(card(page).getByText("iryo and Ouigo trains aren't included.")).toBeVisible();
  await expect(card(page).locator(".change").first()).toContainText(/to change at Barcelona Sants/);
});

test("an old timetable has its date on it, and a country without one says so", async ({ page }) => {
  await page.goto("/?train=seoul-kr~busan-kr");
  await expect(card(page).getByRole("note")).toContainText("Timetable from November 1, 2026.");
  await page.goto("/?train=seoul-kr");
  await expect(list(page).getByRole("note")).toContainText("Timetable from November 1, 2026.");
  await page.goto("/?train=vienna-at");
  await expect(list(page).getByRole("note")).toContainText("Many trains in Austria are missing.");
  await expect(list(page).getByText(/a day|a week/)).toHaveCount(0);
});

test("a place without trains is never said to have none", async ({ page }) => {
  await page.goto("/?train");
  await look(page, "mexic");
  await expect(page.getByRole("option").first()).toContainText("No train data yet");
  await page.keyboard.press("Enter");
  await expect(title(page)).toContainText(phone(page) ? "No train data here yet" : "We don't have train data for Mexico yet");
  await expect(page.getByRole("note")).toContainText("There may well be plenty of trains.");
  await page.goto("/?train=nowhere-xx");
  await expect(page.getByText("We don't know a place with trains at that address.")).toBeVisible();
});

test("timetables that stop being updated are labelled, then hidden", async ({ page }) => {
  await page.clock.setFixedTime("2027-01-20T12:00:00Z");
  await page.goto("/?train=paris-fr");
  await expect(page.getByRole("note")).toContainText("last read on Dec 30, 2026");
  await page.clock.setFixedTime("2027-03-01T12:00:00Z");
  await page.reload();
  await expect(page.getByText("We don't know a place with trains at that address.")).toBeVisible();
  await page.goto("/?train=seoul-kr");
  await expect(title(page)).toContainText("by direct train");
});

test("trains that won't download can be tried again, and hotels still work", async ({ page }) => {
  await page.route("**/data/trains-*/**", (route) => route.abort());
  await page.goto("/?train=paris-fr");
  await expect(page.getByText("We couldn't load the trains.")).toBeVisible();
  await side(page).getByRole("button", { name: "Hotels" }).click();
  await expect(page.getByRole("heading", { name: "Where are you headed?" })).toBeVisible();
  await side(page).getByRole("button", { name: "Trains" }).click();
  await page.unroute("**/data/trains-*/**");
  await list(page).getByRole("button", { name: "Try again" }).click();
  await expect(title(page)).toContainText("by direct train");
});

test("the list doesn't wait for the railways' lines, or need them", async ({ page }) => {
  let asked = 0;
  await page.route("**/tracks-*.json", (route) => { asked++; return route.abort(); });
  await page.goto("/?rail=amtrak");
  await expect(title(page)).toHaveText("Amtrak");
  await expect.poll(() => asked).toBe(1);
  await list(page).getByRole("button", { name: /^California Zephyr/ }).click();
  await expect(list(page).locator(".stops li").first()).toContainText("Chicago");
  await expect(page.locator(".train")).toHaveCount(1);
});

test("every timetable is credited", async ({ page }) => {
  await page.goto("/?train");
  await page.getByRole("button", { name: "About and credits" }).click();
  const about = page.getByRole("dialog", { name: "About Pinpoints" });
  await expect(about.getByText(/^France: SNCF Voyageurs/)).toBeVisible();
  await expect(about.getByText(/^South Korea: Korail/)).toBeVisible();
  await page.goto("/?train=paris-fr");
  await expect(list(page).getByText(/^Long-distance trains only.*Timetables: .*SNCF Voyageurs/)).toBeVisible();
});

test("the choices hold their names at every size", async ({ page }) => {
  const sizes = phone(page) ? [[390, 844], [390, 664], [375, 667], [360, 640], [320, 568], [568, 320], [667, 375]] : [[760, 900], [844, 390], [932, 430], [1024, 768], [1440, 900]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width: width!, height: height! });
    for (const url of ["/?train=paris-fr", "/?train=paris-fr~lyon-fr", "/?rail=amtrak", "/?rail=amtrak&line=california-zephyr"]) {
      await page.goto(url);
      await expect(page.locator(".pick:visible").first()).toBeVisible();
      const out = await page.evaluate(() => [...document.querySelectorAll(".pick")].filter((pick) => pick.checkVisibility()).flatMap((pick) => {
        const box = pick.getBoundingClientRect();
        return [...pick.querySelectorAll("button")].filter((b) => {
          const own = b.getBoundingClientRect();
          return own.left < box.left || own.right > box.right + 0.5 || box.right > innerWidth || (b.scrollWidth > b.clientWidth + 1 && b.clientWidth);
        }).map((b) => b.textContent);
      }));
      expect(out, `${width}x${height} ${url}`).toEqual([]);
    }
  }
});

test("nothing on a phone is wider than the screen", async ({ page }) => {
  for (const url of ["/?train", "/?train=paris-fr", "/?train=paris-fr~lyon-fr", "/?train=paris-fr~madrid-es", "/?rail=amtrak", "/?rail=amtrak&line=acela"]) {
    await page.goto(url);
    await expect(page.locator("h1:visible, .card h2:visible").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await page.evaluate(() => [...document.querySelectorAll(".list, .card .in")].filter((e) => e.scrollWidth > e.clientWidth).length)).toBe(0);
  }
});
