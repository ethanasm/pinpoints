# Pinpoints

See where you can fly nonstop, find hotels there by loyalty program, and follow the
long-distance trains, all on one map.

Explore comes first: start from your city, or from two cities when you want to meet
someone, and narrow the places down by hotel program, flight time and typical weather.
Hotels, Flights and Trains each look at one thing closely. Flights has an airline's route map,
everywhere an airport goes nonstop, or who flies a route and about how often. Trains has the same for
train companies, cities and routes, with every long-distance train of a day. Saved keeps
what you want to come back to, in your browser only.

One map fills the window, with the list in a panel over it and one search for
everything. From far away the map is a globe. It has light and dark colors, and works on a phone.

**The start screen: everywhere you can fly nonstop**

<p>
  <img src="docs/start-desktop.webp" height="380" alt="The start screen on a computer: Where can you go? and a search, beside a globe at night with lines to everywhere San Francisco flies nonstop.">
  <img src="docs/start-phone.webp" height="380" alt="The same on a phone, with the globe rising from the bottom.">
</p>

**Explore: somewhere warm in March with a Hyatt, nonstop from San Francisco**

Pick a month and a hotel program, see the 37 places that fit, open Maui for who flies
there and what March is like, and go on to its four Hyatts.

<p>
  <img src="docs/explore-desktop-1.webp" width="49%" alt="Choosing the month: the weather menu with March and Warm ticked, over a globe with lines from San Francisco to the places that fit.">
  <img src="docs/explore-desktop-2.webp" width="49%" alt="The 37 destinations, each with its flight time, number of Hyatts and average afternoon high in March.">
  <img src="docs/explore-desktop-3.webp" width="49%" alt="Maui: an afternoon high of 82°F in March, United and Alaska with their flight times, and four Hyatts within 40 miles.">
  <img src="docs/explore-desktop-4.webp" width="49%" alt="The four Hyatts near Maui’s airport, nearest first, on a map of the island.">
</p>

**Explore: where two people can meet, one from San Francisco and one from Boston**

Both fly nonstop, six hours or less each, and there has to be a Hyatt. 43 places fit, and
Denver is two hours for one and four for the other.

<p>
  <img src="docs/explore-phone-1.webp" width="23%" alt="The filters on a phone: Hyatt, and a flight of six hours or less.">
  <img src="docs/explore-phone-2.webp" width="23%" alt="The 43 destinations both can reach, with each person’s flight time.">
  <img src="docs/explore-phone-3.webp" width="23%" alt="Denver: 2 hours 1 minute from San Francisco and 4 hours 12 minutes from Boston, on a map with both flights.">
  <img src="docs/explore-phone-4.webp" width="23%" alt="The 21 Hyatts within 40 miles of Denver’s airport, nearest first.">
</p>

**Hotels: everything in Tuscany, by chain**

The chains are Marriott Bonvoy, Hilton, Hyatt, IHG, Accor, Four Seasons, Rosewood, Auberge
Collection, Wyndham and 1 Hotels.

<p>
  <img src="docs/hotels-desktop.webp" height="380" alt="The Hotels side on a computer: a panel with 38 hotels in Tuscany by chain, over a map with their pins.">
  <img src="docs/hotels-phone.webp" height="380" alt="The same on a phone in dark colors, with the list on a sheet over the map.">
</p>

**Flights: where United goes from San Francisco, and who flies to Tokyo**

<p>
  <img src="docs/flights-desktop.webp" height="380" alt="The Flights side on a computer: the 106 places United flies nonstop from San Francisco, listed with flights a week and drawn on a globe at night.">
  <img src="docs/flights-phone.webp" height="380" alt="San Francisco to Tokyo on a phone: the airlines that fly it nonstop, about how often, and their time in the air.">
</p>

**Trains: the routes Amtrak runs, and one of them with its stops**

<p>
  <img src="docs/trains-desktop.webp" height="380" alt="The Trains side on a computer: Amtrak's 45 routes, listed in a panel and drawn on the map.">
  <img src="docs/trains-phone.webp" height="380" alt="The Coast Starlight on a phone: its line from Los Angeles to Seattle, how often it runs and every stop.">
</p>

The site is at https://pinpoints.ethanasm.me. It isn't open to the public yet, so only
invited people can sign in. The data refreshes weekly.

Pinpoints is not affiliated with, or endorsed by, any hotel company,
airline or railway. See
[NOTICE.md](NOTICE.md) for data sources, licenses and trademarks.

## Run it

Node 26 (`.nvmrc`).

```bash
npm ci
PINPOINTS_NEXT=1 PINPOINTS_SAVED=1 npm run dev   # the site at http://localhost:5173, as people get it
npm run typecheck
npm test            # unit tests
npm run e2e         # Playwright, phone and desktop, against the built site
npm run build       # web/dist
npm run data        # rebuild the hotel data from its sources
npm run flights     # rebuild the flight data (see Flights below)
npm run trains      # rebuild the train data (see Trains below)
npm run tracks      # find the railways that new trains run on
npm run climate     # rebuild the typical weather (see Weather below)
```

Without the two switches you get the look from before January 2027, which is kept as a way back.
The iPhone app is in `mobile/`.

## Data

`npm run data` merges several weekly [All The Places](https://www.alltheplaces.xyz/)
runs, because single runs have gaps, and fills in the Marriott brands they skip
from [Overture Maps](https://overturemaps.org/). Four Seasons, Rosewood,
Auberge Collection and 1 Hotels are checked by hand. Each hotel keeps the date a source last listed it.

A workflow does this every Monday and commits the result to `main`. If any
chain loses more than 10% of its hotels it fails and the last good data stays.
If the loss is real, run the workflow by hand with `accept_drop`.

## Flights

Airline routes come from [adsb.lol](https://www.adsb.lol/)'s public archive of
tracked flights, and show on the site's Flights side. A workflow reads the week every
Tuesday: one job a day of tracking, about 4 GB each, read as it arrives and never
stored. Regional airlines count as the airline that sells the flight, and freight
and private flights are left out.

A route counts when an airline was tracked on it both ways, at least six times
in four weeks and at least once, either way, in the last seven days. Flights one way only
count when there are about five a week, and flights between two airports of one city
never do, since they are nearly always planes being moved. Tracking is thin in China,
Africa and a few other places, so some routes there are missing.

If the new week looks wrong the workflow commits nothing and the last good data stays. The
next run picks up the week that failed. To publish anyway, run it by hand
with `accept`.

`data/flights.json` is under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/),
which asks for credit to adsb.lol and for changes to be shared alike.

## Trains

Search a train company for its map, a city for everywhere it goes by direct train,
or a route for who runs it and every train of a day. `npm run trains` reads the
timetables that railways and governments publish, for one ordinary week in the next
two, and keeps the long-distance trains. A train listed in two countries' files counts once, and one
that is cut at a border is joined again. Each source has its own file in
`data/trains/`, on its own terms.

The lines on the map follow the railway. `npm run tracks` takes the tracks from
Overture Maps, which has them from OpenStreetMap, finds the way between every two
stops and writes `data/tracks.json`, with track that several trains share kept once.
Where a timetable says which railway its trains take, as Amtrak's does, the lines keep
to it. Elsewhere it is the likeliest way, by distance and the track other trains use.

A workflow does this every Wednesday. A source that can't be read, or that lost
more than 15% of its trains, keeps its last good file.

## Weather

Typical weather by month is an average of 1991 to 2020 from [Meteostat](https://meteostat.net/), at stations near each
airport. It is never a forecast, and a place without a station nearby says that it isn't known.
`npm run climate` rebuilds it by hand.

## Deploys

Every push to `main` runs CI. When it passes, `.github/workflows/deploy-worker.yml` deploys the live
site, a Cloudflare Worker with sign-in and payment (`worker/wrangler.jsonc`), and
`.github/workflows/deploy.yml` publishes a spare copy to GitHub Pages. The Worker answers at the
live address only while Cloudflare has a route for it. Taking that route away brings the copy on GitHub Pages back.

Until the site opens, only the people in its `TEST_PEOPLE` secret can sign in. Keep it after that, because their
sign-ins aren't counted. The list is read at sign-in, so
taking someone off it also means deleting their account, and an address hidden by Apple has to be on
it as Apple made it. `scripts/worker-keys.sh` asks for the Worker's keys, on a Mac, and puts them in place. Google sign-in and
payment can be tried with test keys on your own machine, with `npm run dev:worker`. Apple's sign-in
can't, and Stripe's and RevenueCat's webhooks have to be forwarded there.

The repo's settings (ruleset, merge options, Pages, deploy key) are applied by
`scripts/setup-repo.sh`; `scripts/setup-repo.sh --check` prints them.

## License

The code is public to read, use, change and share under the
[PolyForm Shield License](LICENSE), but not to build a product that competes with
Pinpoints. The data keeps its sources' terms, listed in [NOTICE.md](NOTICE.md).
