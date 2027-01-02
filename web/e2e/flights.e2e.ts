import { expect, test, type Page } from "@playwright/test";

const TILES = "https://tiles.openfreemap.org/**";
const phone = (page: Page) => page.viewportSize()!.width < 760;

test.beforeEach(async ({ page }) => {
  await page.route(TILES, (route) => route.abort());
  await page.route("https://maps.googleapis.com/**", (route) => route.abort());
  // The fixed flights are from Dec 14 to 20, 2026, and the page says so once they are old.
  await page.clock.setFixedTime("2026-12-28T12:00:00Z");
});

/** Opens the search and types. */
async function look(page: Page, text: string): Promise<void> {
  await page.getByRole("combobox").click();
  await page.keyboard.type(text);
}
const title = (page: Page) => page.locator(".title h1");
const list = (page: Page) => page.locator(".panel .list");
/** What each look calls the way to an airport's hotels, and their list. */
const [HYATTS, SJD_TITLE] = process.env.PINPOINTS_NEXT === "1" ? [/^\d+ Hyatt, hotels within 40 miles of SJD$/, /^\d+ hotels near SJD$/] : ["See Hyatt hotels near Los Cabos", /^\d+ hotels in the SJD airport area$/];
const card = (page: Page) => page.locator(".card");
const side = (page: Page) => page.getByLabel("What to look for");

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
  await expect(page.getByRole("group", { name: "To start with" }).getByRole("button", { name: /^San Francisco to Tokyo/ })).toBeVisible();
  await look(page, "sfo to tokyo");
  await expect(page.getByRole("option").first()).toContainText("San Francisco to Tokyo");
  await expect(page.getByRole("option").first()).toContainText("4 airlines");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/?fly=SFO~TYO");
  await expect(card(page).getByRole("heading", { name: "San Francisco to Tokyo" })).toBeFocused();
  await expect(card(page)).toContainText("4 airlines nonstop");
  await expect(card(page).getByRole("heading", { name: /To Tokyo Narita/ })).toBeVisible();
  await expect(card(page).getByRole("button", { name: /^ANA.*\d+ a week/ }).first()).toBeVisible();
  await expect(page).toHaveTitle("San Francisco to Tokyo · Pinpoints");
  await card(page).getByRole("button", { name: "Swap direction" }).click();
  await expect(page).toHaveURL("/?fly=TYO~SFO");
  await expect(card(page).getByRole("heading", { name: "Tokyo to San Francisco" })).toBeVisible();
  await card(page).getByRole("button", { name: /^ANA/ }).first().click();
  await expect(page).toHaveURL("/?airline=ANA");
});

test("a route opens beside the list it came from, and shutting it goes back to its row", async ({ page }) => {
  await page.goto("/?fly=SFO");
  const row = list(page).getByRole("button", { name: /^London Heathrow/ });
  await row.click();
  await expect(page).toHaveURL("/?fly=SFO~LHR");
  // A phone has room for one of them.
  if (phone(page)) await expect(title(page)).toBeHidden();
  // And so has the one panel of the new look.
  else if (process.env.PINPOINTS_NEXT === "1") await expect(row).toBeHidden();
  else {
    await expect(title(page)).toContainText("nonstop destinations");
    await expect(row).toHaveAttribute("aria-current", "true");
  }
  await card(page).getByRole("button", { name: "Next route" }).click();
  await expect(page).not.toHaveURL("/?fly=SFO~LHR");
  await card(page).getByRole("button", { name: "Previous route" }).click();
  await expect(page).toHaveURL("/?fly=SFO~LHR");
  await page.keyboard.press("Escape");
  await expect(card(page)).toHaveCount(0);
  await expect(page).toHaveURL("/?fly=SFO");
  await expect(row).toBeFocused();
  await expect(row).toBeInViewport();
  await page.goBack();
  await expect(card(page)).toBeVisible();
});

test("airlines are one tap away, and the rest are in a menu", async ({ page }) => {
  await page.goto("/?fly=SFO");
  const filters = page.getByRole("group", { name: "Filters" });
  const united = filters.getByRole("button", { name: /^United \d+$/ });
  await united.click();
  await expect(page).toHaveURL("/?fly=SFO&airline=UAL");
  await expect(united).toHaveAttribute("aria-pressed", "true");
  await united.click();
  await expect(page).toHaveURL("/?fly=SFO");
  await filters.getByRole("button", { name: /^\d+ more$/ }).click();
  await page.getByRole("radio", { name: /^Lufthansa/ }).click();
  await expect(page).toHaveURL("/?fly=SFO&airline=DLH");
  await expect(filters.getByRole("button", { name: /^Lufthansa/ })).toHaveAttribute("aria-pressed", "true");
  // An airline's own map can start from one of its airports.
  await page.goto("/?airline=UAL");
  await page.getByRole("button", { name: "From anywhere" }).click();
  await page.getByRole("radio", { name: /^San Francisco SFO/ }).click();
  await expect(page).toHaveURL("/?fly=SFO&airline=UAL");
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
  await expect(card(page)).toContainText(/No regular nonstop flights/);
  await expect(card(page).getByText("No airline was tracked flying this regularly in the four weeks to Dec 20.")).toBeVisible();
  await expect(card(page).getByRole("button", { name: /^Lufthansa.*Change in Frankfurt/ })).toBeVisible();
});

test("a hotel chain narrows the places, and a route ends at its hotels", async ({ page }) => {
  await page.goto("/?fly=SFO");
  await page.getByRole("button", { name: "Any hotel chain" }).click();
  await page.getByRole("radio", { name: /^Hyatt/ }).click();
  await expect(page).toHaveURL("/?fly=SFO&chain=hyatt");
  await expect(title(page)).toContainText(/of \d+ nonstop destinations have a Hyatt/);
  await list(page).getByRole("button", { name: /^Los Cabos SJD.*Hyatt/ }).click();
  await card(page).getByRole("button", { name: HYATTS }).click();
  await expect(page).toHaveURL(/\/\?in=near:SJD,[-\d.,]+&chain=hyatt$/);
  await expect(title(page)).toHaveText(SJD_TITLE);
  // The map settles on them without the list going after what else it shows.
  await page.waitForTimeout(3000);
  await expect(title(page)).toHaveText(SJD_TITLE);
});

test("a route shows the trains between its two cities, and they open in Trains", async ({ page }) => {
  await page.goto("/?fly=SFO~ORD");
  const zephyr = card(page).getByRole("button", { name: /^California Zephyr.*Amtrak, direct from Emeryville/ });
  const heading = card(page).getByRole("heading", { name: "Trains from San Francisco to Chicago" });
  await expect(heading).toBeVisible();
  // The new look keeps them shut.
  if (process.env.PINPOINTS_NEXT === "1") await heading.click();
  await expect(zephyr).toBeVisible();
  await zephyr.click();
  await expect(page).toHaveURL("/?train=emeryville-us~chicago-us");
  await expect(side(page).getByRole("button", { name: "Trains" })).toHaveAttribute("aria-pressed", "true");
  await expect(card(page).getByRole("heading", { name: "Emeryville to Chicago", exact: true })).toBeVisible();
  await page.goBack();
  await expect(card(page).getByText("Hiawatha")).toHaveCount(0);
  // Nobody takes a train to Tokyo, so it says nothing of them.
  await page.goto("/?fly=SFO~TYO");
  await expect(card(page).getByRole("button", { name: "Swap direction" })).toBeVisible();
  await expect(card(page).getByText("Trains from")).toHaveCount(0);
});

test("a route is whole when the trains don't load", async ({ page }) => {
  await page.route("**/data/trains-*/**", (route) => route.abort());
  await page.goto("/?fly=SFO~ORD");
  await expect(card(page).getByRole("button", { name: /^United/ })).toBeVisible();
  await expect(card(page).getByRole("button", { name: "Swap direction" })).toBeVisible();
  await expect(card(page).getByText("Trains from")).toHaveCount(0);
});

test("missing flights are owned up to, and a way tracked badly has no count", async ({ page }) => {
  await page.goto("/?fly=LOS");
  await expect(list(page).getByRole("note")).toContainText("Most flights at Lagos are missing");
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
    await expect(page.locator(".tries button, .row").filter({ visible: true }).first()).toBeVisible();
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
  await expect(card(page)).toContainText("No regular nonstop flights");
  await expect(page.getByText("Both airports serve Tokyo.")).toBeVisible();
  await expect(page.getByText("One stop, same airline")).toHaveCount(0);
});

test("pointing at a place marks it on the map and in the list, and a click on the map opens it", async ({ page }) => {
  test.skip(phone(page), "nothing to point with");
  await page.goto("/?fly=SFO");
  const row = list(page).getByRole("button", { name: /^Los Angeles LAX/ });
  const tag = page.locator(".map .tag.main", { hasText: "Los Angeles" });
  // The map comes after the list.
  await expect(async () => { await title(page).hover(); await row.hover(); await expect(tag).toBeVisible({ timeout: 500 }); }).toPass();
  const box = (await tag.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height + 10];
  await title(page).hover();
  await expect(tag).toHaveCount(0);
  await page.mouse.move(x, y);
  await expect(tag).toBeVisible();
  await expect(page.locator(".row.hot")).toContainText("Los Angeles");
  await page.mouse.click(x, y);
  await expect(page).toHaveURL("/?fly=SFO~LAX");
  await expect(card(page)).toBeVisible();
});

test("lines that come late are still drawn when the side has changed meanwhile", async ({ page }) => {
  let go = () => {};
  const held = new Promise<void>((resolve) => { go = resolve; });
  await page.route(/\/assets\/lines-[^/]*\.js$/, async (route) => { await held; await route.continue(); });
  await page.goto("/?fly=SFO");
  await expect(page.locator(".title h1")).toHaveText(/nonstop destinations$/);
  await page.getByRole("button", { name: "Trains", exact: true }).click();
  await page.getByRole("combobox").fill("paris");
  await page.getByRole("option", { name: /^Paris/ }).first().click();
  // Off the row it clicked, or it rests on another town's and lights that up.
  await page.mouse.move(2, 2);
  go();
  await expect(page.locator(".tag.main")).toHaveText(/Paris/);
  await expect(page.locator(".tag.main")).toHaveCount(1);
});

test("from an origin and a program to one hotel, and Back step by step to the same results", async ({ page, browser }) => {
  await page.goto("/?fly=SFO");
  const all = await title(page).textContent();
  const before = await page.evaluate(() => history.length);
  // Changing what is picked is no step for Back to go through.
  for (const name of ["Hyatt", "Hilton", "Hyatt"]) {
    await page.getByRole("button", { name: /^(Any hotel chain|Hyatt|Hilton)$/ }).click();
    await page.getByRole("radio", { name: new RegExp(`^${name}`) }).click();
  }
  await expect(page).toHaveURL("/?fly=SFO&chain=hyatt");
  expect(await page.evaluate(() => history.length)).toBe(before);
  const results = (await title(page).textContent())!;
  expect(results).not.toBe(all);

  // The same place from the list and from the map, with the same count.
  const row = list(page).getByRole("button", { name: /^Los Cabos SJD.*Hyatt/ });
  const says = Number(/(\d+) Hyatt/.exec((await row.textContent())!)![1]);
  await row.click();
  await expect(page).toHaveURL("/?fly=SFO~SJD&chain=hyatt");
  await card(page).getByRole("button", { name: HYATTS }).click();
  await expect(list(page).locator("[data-hotel]")).toHaveCount(says);
  const nearby = page.url();
  const hotel = list(page).locator("[data-hotel]").first();
  const name = (await hotel.locator("b").first().textContent())!;
  await hotel.click();
  await expect(card(page).getByRole("heading", { name })).toBeVisible();

  // Someone else opens the same link, and sees the same hotel with the same others around it.
  const other = await (await browser.newContext({ baseURL: new URL(page.url()).origin })).newPage();
  await other.route(TILES, (route) => route.abort());
  await other.route("https://maps.googleapis.com/**", (route) => route.abort());
  await other.goto(page.url());
  await expect(card(other).getByRole("heading", { name })).toBeVisible();
  await expect(other.locator(".title h1")).toHaveText(SJD_TITLE);
  await other.context().close();

  await card(page).getByRole("button", { name: "Close" }).click();
  await expect(page).toHaveURL(nearby);
  await page.goBack();
  await expect(page).toHaveURL("/?fly=SFO~SJD&chain=hyatt");
  await expect(card(page).getByRole("heading", { name: "San Francisco to Los Cabos" })).toBeVisible();
  await card(page).getByRole("button", { name: "Close" }).click();
  await expect(title(page)).toHaveText(results);
  await page.reload();
  await expect(title(page)).toHaveText(results);
});
