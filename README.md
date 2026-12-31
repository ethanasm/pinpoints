# Pinpoints

Find hotels in your loyalty programs, see which airlines fly there nonstop, and follow
the long-distance trains, all on one map. Pick a place, filter by chain or brand, and see
what's there.

It has two more sides. Flights: search an airline for its route map, an airport for
everywhere it goes nonstop, or a route for who flies it and about how often. Trains:
the same for train companies, cities and routes, with every long-distance train of a day.

One map fills the window, with the list in a panel over it and one search for all three
sides. From far away the map is a globe. It has light and dark colors, and works on a phone.

**The start screen: every hotel as a light on the globe**

<p>
  <img src="docs/start-desktop.webp" height="380" alt="The start screen on a computer: Where are you headed? and a search, beside a globe at night with a light wherever there are hotels.">
  <img src="docs/start-phone.webp" height="380" alt="The same on a phone, with the globe rising from the bottom.">
</p>

**Hotels: everything in Tuscany, by chain**

The chains are Marriott Bonvoy, Hilton, Hyatt, IHG, Accor, Four Seasons, Rosewood and Auberge Collection.

<p>
  <img src="docs/hotels-desktop.webp" height="380" alt="The Hotels side on a computer: a panel with 36 hotels in Tuscany by chain, over a map with their pins.">
  <img src="docs/hotels-phone.webp" height="380" alt="The same on a phone in dark colors, with the list on a sheet over the map.">
</p>

**Flights: where United goes from San Francisco, and who flies to Tokyo**

<p>
  <img src="docs/flights-desktop.webp" height="380" alt="The Flights side on a computer: the 106 places United flies nonstop from San Francisco, listed with flights a week and drawn on a globe at night.">
  <img src="docs/flights-phone.webp" height="380" alt="San Francisco to Tokyo on a phone: the four airlines that fly it nonstop, and about how often.">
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
npm run dev         # the site at http://localhost:5173
npm run typecheck
npm test            # unit tests
npm run e2e         # Playwright, phone and desktop, against the built site
npm run build       # web/dist
npm run data        # rebuild the hotel data from its sources
npm run flights     # rebuild the flight data (see Flights below)
npm run trains      # rebuild the train data (see Trains below)
npm run tracks      # find the railways that new trains run on
```

## Data

`npm run data` merges several weekly [All The Places](https://www.alltheplaces.xyz/)
runs, because single runs have gaps, and fills in the Marriott brands they skip
from [Overture Maps](https://overturemaps.org/). Four Seasons, Rosewood
and Auberge Collection are checked by hand. Each hotel keeps the date a source last listed it.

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

## Deploys

Every push to `main` runs CI. When it passes, `.github/workflows/deploy.yml`
publishes `web/dist` to GitHub Pages.

The site with sign-in and payment is a Cloudflare Worker (`worker/wrangler.jsonc`). It is
deployed too, and answers at the live address only while Cloudflare has a route for it. Taking
that route away brings GitHub Pages back. Until it opens, only invited people can sign in.

Sign-in and payment are tried on a private test site with test keys and its own database. Only the people in its `TEST_PEOPLE`
secret can sign in. The list is read at sign-in, so taking someone off it also means
deleting their account there, and an address hidden by Apple has to be on it as Apple
made it.
`.github/workflows/deploy-test.yml` deploys both from `main`, the test site with
`worker/wrangler.test.jsonc`. `scripts/test-site-keys.sh` asks for their keys, on a Mac, and
puts them in place. `scripts/test-site-keys.sh live` asks for the live site's payment keys, once
paying has been tried on the test site.

The repo's settings (ruleset, merge options, Pages, deploy key) are applied by
`scripts/setup-repo.sh`; `scripts/setup-repo.sh --check` prints them.

## License

The code is public to read, use, change and share under the
[PolyForm Shield License](LICENSE), but not to build a product that competes with
Pinpoints. The data keeps its sources' terms, listed in [NOTICE.md](NOTICE.md).
