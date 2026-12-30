import { expect, test, type Page } from "@playwright/test";

const TILES = "https://tiles.openfreemap.org/**";
const phone = (page: Page) => page.viewportSize()!.width < 760;

test.beforeEach(async ({ page }) => {
  await page.route(TILES, (route) => route.abort());
  await page.route("https://maps.googleapis.com/**", (route) => route.abort());
  // The fixed flights are from Dec 14 to 20, 2026, and the page says so once they are old.
  await page.clock.setFixedTime("2026-12-28T12:00:00Z");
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

test("the switch goes to flights and back to where the hotels were", async ({ page }) => {
  await page.goto("/?in=maui-us-hi&chain=hyatt");
  await expect(title(page)).toContainText("Maui");
  await side(page).getByRole("button", { name: "Flights" }).click();
  await expect(page.getByRole("heading", { name: "Where can you fly nonstop?" })).toBeVisible();
  await expect(side(page).getByRole("button", { name: "Flights" })).toHaveAttribute("aria-pressed", "true");
  await expect(side(page).getByRole("button", { name: "Flights" })).toBeFocused();
  await expect(page).toHaveTitle("Flights · Pinpoints");
  await side(page).getByRole("button", { name: "Hotels" }).click();
  await expect(title(page)).toContainText("Maui");
  await expect(page).toHaveURL(/in=maui-us-hi&chain=hyatt/);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Where can you fly nonstop?" })).toBeVisible();
});

test("a route is one search away, and says who flies it and how often", async ({ page }) => {
  await page.goto("/?fly");
  await expect(page.getByText("For example")).toBeVisible();
  await look(page, "sfo to tokyo");
  await expect(page.getByRole("option").first()).toContainText("San Francisco to Tokyo");
  await expect(page.getByRole("option").first()).toContainText("4 airlines");
  await page.keyboard.press("Enter");
  await expect(title(page)).toContainText("4 airlines");
  await expect(page).toHaveURL("/?fly=SFO~TYO");
  await expect(list(page).getByRole("heading", { name: /To Tokyo Narita/ })).toBeVisible();
  await expect(list(page).getByRole("button", { name: /^ANA.*about \d+ a week/ }).first()).toBeVisible();
  await expect(page).toHaveTitle("San Francisco to Tokyo · Pinpoints");
});

test("an airport lists its destinations and its airlines, and each leads on", async ({ page }) => {
  await page.goto("/?fly=SFO");
  await expect(title(page)).toContainText("nonstop destinations");
  await expect(list(page).getByRole("button", { name: /^Los Angeles LAX/ })).toBeVisible();
  await page.getByRole("button", { name: "Airlines", exact: true }).click();
  await expect(page).toHaveURL("/?fly=SFO&by=airline");
  await list(page).getByRole("button", { name: /^United/ }).click();
  await expect(page).toHaveURL("/?fly=SFO&airline=UAL");
  await list(page).getByRole("button", { name: "See all of United's routes" }).click();
  await expect(page).toHaveURL("/?airline=UAL");
  await expect(title(page)).toContainText("airports");
  await expect(page).toHaveTitle("United routes · Pinpoints");
  // Back retraces it.
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL("/?fly=SFO&by=airline");
  await page.getByRole("button", { name: "Destinations", exact: true }).click();
  await list(page).getByRole("button", { name: /^London Heathrow/ }).click();
  await expect(page).toHaveURL("/?fly=SFO~LHR");
});

test("with no nonstop it says none was tracked, and who flies there with one stop", async ({ page }) => {
  await page.goto("/?fly=SFO~ATH");
  await expect(title(page)).toContainText(/No regular nonstop flights/);
  await expect(list(page).getByText("No airline was tracked flying this regularly in the four weeks to Dec 20.")).toBeVisible();
  await expect(list(page).getByRole("button", { name: /^Lufthansa.*Change in Frankfurt/ })).toBeVisible();
});

test("a hotel chain narrows the places, and a route ends at its hotels", async ({ page }) => {
  await page.goto("/?fly=SFO");
  await page.getByRole("button", { name: "Any hotel chain" }).click();
  await page.getByRole("radio", { name: /^Hyatt/ }).click();
  await expect(page).toHaveURL("/?fly=SFO&chain=hyatt");
  await expect(title(page)).toContainText(/of \d+ nonstop destinations have a Hyatt/);
  await list(page).getByRole("button", { name: /^Los Cabos SJD.*Hyatt/ }).click();
  await list(page).getByRole("button", { name: "See Hyatt hotels in Los Cabos" }).click();
  await expect(page).toHaveURL("/?in=los-cabos-mx-bcs&chain=hyatt");
  await expect(title(page)).toContainText("Los Cabos");
});

test("missing flights are owned up to, and a way tracked badly has no count", async ({ page }) => {
  await page.goto("/?fly=LOS");
  await expect(page.getByRole("note")).toContainText("Most flights at Lagos are missing");
  await expect(list(page).getByRole("button", { name: /^London Heathrow.*too few tracked to say how often/ })).toBeVisible();
  await expect(list(page).getByRole("button", { name: /^London Heathrow.*a week/ })).toHaveCount(0);
});

test("an airport or airline it doesn't know gets a plain answer", async ({ page }) => {
  await page.goto("/?fly=QQQ");
  await expect(page.getByText("We don't know an airport with the code QQQ.")).toBeVisible();
  await page.goto("/?airline=QQQ");
  await expect(page.getByText("That airline wasn't tracked flying any route regularly in the last four weeks.")).toBeVisible();
});

test("old flights are labelled, and very old ones aren't shown", async ({ page }) => {
  await page.clock.setFixedTime("2027-01-08T12:00:00Z");
  await page.goto("/?fly=SFO");
  await expect(page.getByRole("note").first()).toContainText("These flights are from Dec 14 to 20, 2026.");
  await page.clock.setFixedTime("2027-03-01T12:00:00Z");
  await page.reload();
  await expect(page.getByText("Flights are out of date.")).toBeVisible();
  await expect(page.locator(".row")).toHaveCount(0);
});

test("flights that won't download can be tried again, and hotels still work", async ({ page }) => {
  await page.route("**/data/flights-*/**", (route) => route.abort());
  await page.goto("/?fly=SFO");
  await expect(page.getByText("We couldn't load the flights.")).toBeVisible();
  await side(page).getByRole("button", { name: "Hotels" }).click();
  await expect(page.getByRole("heading", { name: "Where are you headed?" })).toBeVisible();
  await page.goBack();
  await page.unroute("**/data/flights-*/**");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(title(page)).toContainText("nonstop destinations");
});

test("the list works when the map's background doesn't, and the hotels never load flights", async ({ page }) => {
  await page.goto("/?fly=SFO");
  await expect(page.getByText("The map background isn't loading.")).toBeVisible({ timeout: 15_000 });
  await expect(list(page).locator(".row").first()).toBeVisible();
  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  await page.goto("/?in=tuscany-it");
  await expect(title(page)).toContainText("Tuscany");
  expect(asked.filter((url) => url.includes("/data/flights-"))).toEqual([]);
});

test("nothing hangs off the side of the screen", async ({ page }) => {
  for (const url of ["/?fly", "/?fly=SFO", "/?fly=SFO~TYO", "/?airline=UAL", "/?fly=LOS"]) {
    await page.goto(url);
    await expect(page.locator(".tile, .row").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), url).toBeLessThanOrEqual(0);
  }
});

test("typing a destination keeps the airline that was picked, and a city's own airport is no route", async ({ page }) => {
  await page.goto("/?fly=SFO&airline=UAL");
  await expect(title(page)).toContainText(/destination|United flies/);
  await look(page, "tokyo");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/?fly=SFO~TYO&airline=UAL");
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const [address, kept] of [["/?fly=TYO~NRT", "/?fly=TYO"], ["/?fly=NRT~TYO", "/?fly=NRT"]] as const) {
    await page.goto(address);
    await expect(page).toHaveURL(kept);
    await expect(title(page)).toContainText("nonstop destinations");
    await expect(page.locator("main")).toHaveCount(1);
    await side(page).getByRole("button", { name: "Hotels" }).click();
    await expect(title(page)).toHaveCount(0);
    await page.goBack();
    await expect(title(page)).toContainText("nonstop destinations");
  }
  expect(errors).toEqual([]);
});

test("a hop between a city's own airports says why it isn't there", async ({ page }) => {
  await page.goto("/?fly=HND~NRT");
  await expect(title(page)).toContainText("No regular nonstop flights");
  await expect(page.getByText("Both airports serve Tokyo.")).toBeVisible();
  await expect(page.getByText("One stop, same airline")).toHaveCount(0);
});
