import { expect, test, type Page } from "@playwright/test";

const phone = (page: Page) => page.viewportSize()!.width < 760;

test.beforeEach(async ({ page }) => {
  await page.route("https://tiles.openfreemap.org/**", (route) => route.abort());
  await page.route("https://maps.googleapis.com/**", (route) => route.abort());
  // A Tuesday. The fixed timetables were read on Dec 30, 2026, and say so once they are old.
  await page.clock.setFixedTime("2027-01-05T20:00:00Z");
});

/** Opens the search the way each screen size does, and types. */
async function look(page: Page, text: string): Promise<void> {
  if (phone(page)) await page.locator(".where").click();
  else await page.getByRole("combobox").click();
  await page.keyboard.type(text);
}
const title = (page: Page) => page.locator(".total h1");
const list = (page: Page) => page.locator(".side .scroll").first();
const side = (page: Page) => page.getByRole("group", { name: "What to look for" });

test("the switch goes between all three sides, and each is where it was left", async ({ page }) => {
  await page.goto("/?in=maui-us-hi");
  await side(page).getByRole("button", { name: "Trains" }).click();
  await expect(page.getByRole("heading", { name: "Where can you go by train?" })).toBeVisible();
  await expect(page).toHaveTitle("Trains · Pinpoints");
  await expect(side(page).getByRole("button", { name: "Trains" })).toBeFocused();
  await side(page).getByRole("button", { name: "Flights" }).click();
  await expect(page.getByRole("heading", { name: "Where can you fly nonstop?" })).toBeVisible();
  await side(page).getByRole("button", { name: "Trains" }).click();
  await page.getByRole("button", { name: /Route\s*Paris to Lyon/ }).click();
  await expect(page).toHaveURL("/?train=paris-fr~lyon-fr");
  await side(page).getByRole("button", { name: "Hotels" }).click();
  await expect(title(page)).toContainText("Maui");
  await side(page).getByRole("button", { name: "Trains" }).click();
  await expect(page).toHaveURL("/?train=paris-fr~lyon-fr");
});

test("a route is one search away, and says who runs it, how often and every train of a day", async ({ page }) => {
  await page.goto("/?train");
  await expect(page.getByText("For example")).toBeVisible();
  await look(page, "paris to lyon");
  await expect(page.getByRole("option").first()).toContainText("Paris to Lyon");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/?train=paris-fr~lyon-fr");
  await expect(page).toHaveTitle("Paris to Lyon by train · Pinpoints");
  await expect(title(page)).toContainText(phone(page) ? /^(About )?\d+ direct trains a day/ : "2 companies run direct trains from Paris to Lyon");
  await expect(list(page).getByRole("button", { name: /^TGV INOUI SNCF.*from 1h 5\dm/ }).first()).toBeVisible();
  await expect(list(page).getByRole("heading", { name: /Every train on a Tuesday/ })).toBeVisible();
  const trips = list(page).locator(".trip > button");
  await expect(trips.first()).toContainText(/^\d+:\d\d AM to \d+:\d\d AM/);
  const tuesday = await trips.count();
  await list(page).getByRole("button", { name: "Sunday" }).click();
  await expect(page).toHaveURL("/?train=paris-fr~lyon-fr&day=sun");
  await expect(list(page).getByRole("heading", { name: /Every train on a Sunday/ })).toBeVisible();
  expect(await trips.count()).not.toBe(tuesday);
});

test("a train opens to every stop, with the time at each", async ({ page }) => {
  await page.goto("/?train=paris-fr~barcelona-es");
  const train = list(page).locator(".trip > button").first();
  await train.click();
  await expect(train).toHaveAttribute("aria-expanded", "true");
  const stops = list(page).locator(".stops li");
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
  await page.getByRole("button", { name: "All companies" }).click();
  await page.getByRole("radio", { name: /^Eurostar/ }).click();
  await expect(page).toHaveURL("/?train=paris-fr&rail=eurostar");
  await list(page).getByRole("button", { name: "See all of Eurostar's trains" }).click();
  await expect(page).toHaveURL("/?rail=eurostar");
  await expect(page).toHaveTitle("Eurostar trains · Pinpoints");
});

test("a train company lists its routes, and each opens to its line and every stop", async ({ page }) => {
  await page.goto("/?train");
  await look(page, "amtr");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/?rail=amtrak");
  await expect(title(page)).toContainText(/\d+ routes/);
  await list(page).getByRole("button", { name: /^California Zephyr Chicago to Emeryville/ }).click();
  await expect(page).toHaveURL("/?rail=amtrak&line=california-zephyr");
  await expect(page).toHaveTitle("California Zephyr, Amtrak · Pinpoints");
  const stops = list(page).locator(".stops li");
  await expect(stops.first()).toContainText("Chicago");
  await expect(stops.last()).toContainText("Emeryville");
  await list(page).getByRole("button", { name: "To Chicago" }).click();
  await expect(page).toHaveURL("/?rail=amtrak&line=california-zephyr&back");
  await expect(stops.first()).toContainText("Emeryville");
  await stops.getByRole("button", { name: "Denver" }).click();
  await expect(page).toHaveURL("/?train=denver-us");
  await expect(list(page).getByText("California Zephyr").first()).toBeVisible();
  await list(page).getByRole("button", { name: "Routes", exact: true }).click();
  await expect(page).toHaveURL("/?train=denver-us&by=route");
  await list(page).getByRole("button", { name: /^California Zephyr/ }).click();
  await list(page).getByRole("button", { name: "See all of Amtrak's routes" }).click();
  await list(page).getByRole("button", { name: "Places", exact: true }).click();
  await expect(page).toHaveURL("/?rail=amtrak&by=place");
  await list(page).getByRole("button", { name: /^Denver/ }).click();
  await expect(page).toHaveURL("/?train=denver-us&rail=amtrak");
});

test("an address of a route that has gone says so", async ({ page }) => {
  await page.goto("/?rail=amtrak&line=gone");
  await expect(list(page).getByText("That route isn't in this timetable.")).toBeVisible();
  await expect(page.getByRole("button", { name: "From anywhere" })).toBeVisible();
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
  await expect(title(page)).toContainText(phone(page) ? "No direct train that we have" : "We don't have a direct train from Paris to Madrid");
  await expect(list(page).getByText("iryo and Ouigo trains aren't included.")).toBeVisible();
  await expect(list(page).locator(".change").first()).toContainText(/to change at Barcelona Sants/);
});

test("an old timetable has its date on it, and a country without one says so", async ({ page }) => {
  await page.goto("/?train=seoul-kr~busan-kr");
  await expect(page.getByRole("note")).toContainText("Timetable from November 1, 2026.");
  await page.goto("/?train=vienna-at");
  await expect(page.getByRole("note")).toContainText("Many trains in Austria are missing.");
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
});

test("the list doesn't wait for the railways' lines, or need them", async ({ page }) => {
  let asked = 0;
  await page.route("**/tracks-*.json", (route) => { asked++; return route.abort(); });
  await page.goto("/?rail=amtrak");
  await expect(title(page)).toContainText(/\d+ routes/);
  await expect.poll(() => asked).toBe(1);
  await list(page).getByRole("button", { name: /^California Zephyr/ }).click();
  await expect(list(page).locator(".stops li").first()).toContainText("Chicago");
});

test("every timetable is credited", async ({ page }) => {
  await page.goto("/?train");
  await page.getByRole("button", { name: "About and credits" }).click();
  const about = page.getByRole("dialog", { name: "About Pinpoints" });
  await expect(about.getByText(/^France: SNCF Voyageurs/)).toBeVisible();
  await expect(about.getByText(/^South Korea: Korail/)).toBeVisible();
});

test("the switch and the tabs hold their names at every size", async ({ page }) => {
  const sizes = phone(page) ? [[390, 844], [390, 664], [375, 667], [360, 640], [320, 568], [568, 320], [667, 375]] : [[760, 900], [844, 390], [932, 430], [1024, 768], [1440, 900]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width: width!, height: height! });
    for (const url of ["/?in=tuscany-it", "/?fly=sfo", "/?train=paris-fr", "/?rail=amtrak", "/?train"]) {
      await page.goto(url);
      await expect(page.locator(".switch")).toBeVisible();
      await expect(page.locator("h1").first()).toBeVisible();
      const out = await page.evaluate(() => [...document.querySelectorAll(".seg")].flatMap((seg) => {
        const box = seg.getBoundingClientRect();
        return [...seg.querySelectorAll("button")].filter((b) => {
          const own = b.getBoundingClientRect();
          const text = [...b.querySelectorAll("span, .icon"), b].filter((e) => getComputedStyle(e).position !== "absolute" && e.scrollWidth > e.clientWidth + 1 && e.clientWidth);
          return own.left < box.left || own.right > box.right + 0.5 || box.right > innerWidth || text.length || document.elementFromPoint(own.left + own.width / 2, own.top + own.height / 2)?.closest("button") !== b;
        }).map((b) => b.textContent);
      }));
      expect(out, `${width}x${height} ${url}`).toEqual([]);
    }
  }
});

test("nothing on a phone is wider than the screen", async ({ page }) => {
  for (const url of ["/?train", "/?train=paris-fr", "/?train=paris-fr~lyon-fr", "/?train=paris-fr~madrid-es", "/?rail=amtrak", "/?rail=amtrak&line=acela"]) {
    await page.goto(url);
    await expect(page.locator("h1").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});
