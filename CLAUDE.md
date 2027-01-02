# Pinpoints

A map for finding hotels by region and loyalty program: Marriott Bonvoy,
Hilton, Hyatt, IHG, Accor, Four Seasons, Rosewood, Auberge Collection, Wyndham and 1 Hotels. A site behind sign-in,
served by `worker/`, with free data that refreshes weekly. GitHub Pages keeps a spare copy. Two more sides show which airline flies where, nonstop, and where long-distance trains go.

## Layout

One npm package, TypeScript strict, Vitest. Worktrees go in
`.claude/worktrees/<name>` inside this repo, never as sibling folders under
`projects/`.

- `web/` the site (Vite, Preact): static files in `public/`, Playwright tests in `e2e/`, and in
  `src/`: `store.ts` holds all state and every change to it, `start.tsx` and `results.tsx` are the two screens of Hotels, `map.ts` its pins
  (loaded after the page, and kept in step by `mapview.tsx`), `lights.ts` the hotels as lights on the start screen's globe, `menu.tsx` the menus that tick several things, and
  `search.ts`, `filter.ts`, `url.ts` and `text.ts` pure functions with tests. `get.ts` downloads a file of the data and gives up when the connection goes silent. `saved.ts` is what can be saved, by its address, `said.ts` what the data says about it and `found.ts` finds saved hotels again, all three for the app too, and `keep.ts` keeps it in a browser.
  `web/src/saved/` is the site's own Saved: the list, its map (`page.ts`, pure) and the heart. It has a switch of its own, which is on
- `web/src/shell/` the frame that all three sides stand in: `shell.tsx` has the start screen, the panel (a sheet on a phone), the card and the chips,
  `find.tsx` and `finds.ts` the one search, and `layout.ts` the sizes, pure
- `web/src/stage/` the one MapLibre map under everything, a globe from afar and a map close by: `stage.ts` draws it, `view.tsx` lets a
  screen use it, and `camera.ts` is where it looks. `web/src/basemap.ts` has its light, dark and night colors
- `shared/look.ts` the colors, type, corners and what is drawn on the maps, for the site and the app. `web/src/style.css` has the same
  colors as variables, and `page.css` the dark ones again. A test keeps them the same and checks that text on them can be read
- `web/support.html` the support page the App Store links to. It is plain HTML styled by `src/page.css`, works without
  JavaScript, follows the device's light or dark, and has to stay open to everyone
- `web/privacy.html` and `web/terms.html` the privacy policy and the terms, made the same way. Each is a promise in the maintainer's name: they approve every change to the
  wording, and a change to what is collected changes the policy first
- `worker/` the server for accounts and the paid site (Cloudflare Worker, D1). `.github/workflows/deploy-worker.yml` deploys it as `pinpoints`
  (`wrangler.jsonc`), the live site, which people get only while Cloudflare has the route `pinpoints.ethanasm.me/*`. There is no test site,
  so try payments with `npm run dev:worker`: `src/accounts/` signs people
  in with Google and Apple, `src/billing/` is Stripe, RevenueCat and who has access, `gate.ts` decides who gets the
  map at `/`, `hourly.ts` is the one timer, `migrations/` the database. Ported from tiny-transit's `worker/`, so take a fix there too
- `web/account.html` and `web/src/account/` the page that sells, signs in and shows the account. Only in the paid build. `front.tsx` is what someone who isn't signed in sees: the start screen's globe, from `web/src/shell/frame.tsx`, without the search or any hotels. `web/src/shell/account.tsx` is the button on the map that leads there and signs out
- `web/src/flights/` and `web/src/trains/` the other two sides, each loaded when someone opens it or types in the search, with the
  same split: `store.ts` for state, and `net.ts`, `view.ts`, `search.ts` and `words.ts` as pure functions. `page.ts` in each decides what a search shows, for the site and the app.
  Flights also has `explore.ts`, several filters at once from one or two places, for Explore.
  Trains also has `service.ts`, which turns trains into the routes a company runs and says which have real names.
  `web/src/explore/` is Explore, only in the new look: `page.ts` and `view.ts` are pure, for the app too, and what needs Pro is asked of `shared/pro.ts`. `access.ts` keeps whether someone has Pro right while the page stays open. `left.ts` remembers, for the tab, how it was left on the way to paying.
  `web/src/side/` is what those two share: the lines and dots on the map (`lines.ts`, `onmap.tsx`), the menus that pick one thing, and rows
- `tools/site/` `pack.ts`, `flights.ts` and `trains.ts` turn `data/` into the files the site downloads, during the Vite build, and
  `lights.ts` the hotels into lights; `globes.ts` draws the globes behind the app's start screens. `thumbs.ts` drew the still maps from before them, which nothing shows any more
- `tools/site/next.ts` the new look: `PINPOINTS_NEXT=1` builds the site with it, as `deploy-worker.yml` and `deploy.yml` do since the maintainer said so on 2027-01-02. Take the switches out there to get the old look back. `X.next.ts` stands in for `X.ts` and `X.next.css` comes after `X.css`, and `web/next/` has what stands in for files in `web/public/`, so a
  change to a file with one may need it in both. The design is in the maintainer's notes. `PINPOINTS_SAVED=1` adds Saved to it, also on. `PINPOINTS_TRACK=1` adds "Track prices in Vacation Price Tracker" to a flight (`web/src/track/`, whose `link.ts` is for the app too, with `mobile/src/track.tsx` as its button, and whose `unknown.ts` has the airports they lack, made by `tools/site/tracker.ts`), and is off until the maintainer says so. Without the switches, `npm run dev`, `npm run build` and Playwright have the old look. CI runs every browser test on the new one, and in Chromium on the old one too. In the new look Explore is what opens first, and the hotels' start is `/?hotels`. A tablet held upright has a phone's layout (`narrow` in `web/src/store.ts`), and Explore keeps its list and its card in one panel. The app takes it when it is bundled (`mobile/metro.config.js`) and, for its icon and launch picture, when it is compiled (`mobile/app.config.ts`). `testflight.yml`, `ios.yml`, `ios-upgrade.yml` and the app's check in `ci.yml` all set it, and `scripts/ios-look.sh` fails a build that has the other look. One that builds on the file it replaces imports it as `././X.ts`
- `tools/site/paid.ts` everything that differs in the paid build (`PINPOINTS_PAID=1`), which is off
- `mobile/` the iPhone app (Expo), a package of its own. It imports the site's `web/src/` pure functions, `data.ts`
  and `basemap.ts` as well as `shared/`, so those must never touch the page. `app/` has the screens, `src/files.ts` reads the data
  on the phone and fetches newer copies, `src/source.ts` hands each kind to its screens, `src/map.tsx` is the hotel map, and `src/side/`
  is what Explore, Flights and Trains share. The app opens on Explore (`src/explore/`), which reads the flights and has everything in it for everyone. The hotels' start is at `/hotels`. `src/keep.ts` keeps what someone saved and `src/heart.tsx` is the button. `src/cluster.ts`, `src/fresh.ts`, `src/near.ts`, `src/position.ts` (when to ask where the phone is), `src/mine.ts` (the programs someone uses) and `src/side/frame.ts` are pure functions with tests
- `mobile/licenses/` license texts that no npm package brings along, such as MapLibre Native's. `tools/site/licenses.ts` puts them with
  the packages' own into `mobile/assets/licenses.json`, which the app shows. CI fails when it is out of date: run `npm run licenses` in `mobile/`.
  It can't see what CocoaPods adds from outside npm, so after adding or updating a native package compare it with `pods.md` in the `ios-app` artifact of `ios.yml`
- `mobile/src/pay/` subscribing through Apple, off unless the app is built with `PINPOINTS_PAID` (`mobile/app.config.ts`).
  `pay.ts` decides everything and `pass.ts` who gets in, both with tests; `shop.ts` is RevenueCat, `login.ts` Google and Apple,
  `demo.ts` a pretend store for the simulator. It talks to `worker/` as `worker/test/iphone.test.ts` checks
- `tools/data/` the data build: `atp.ts` and `overture.ts` read the sources, `merge.ts`,
  `fill.ts` and `regions.ts` are pure functions with tests, `build.ts` runs it all
- `tools/flights/` the flight data build: `archive.ts` and `day.ts` turn a day of adsb.lol's tracking
  archive into flights, `legs.ts`, `ends.ts`, `sold.ts`, `tally.ts`, `weeks.ts` and `gates.ts` are
  pure functions with tests, `build.ts` runs it all
- `tools/trains/` the train data build: `feeds.ts` lists each timetable and which of its trains count as
  long-distance, `gtfs.ts` and `british.ts` read them, `merge.ts` counts each train once and joins those cut at a
  border, `gates.ts` holds back a bad file, `known.ts` has routes to check against, `private.ts` fetches the two
  that need a login, `build.ts` runs it all. `tracks.ts` finds the railway between every two stops for the lines on the
  map: `rails.ts` routes trains over the tracks and `weave.ts` keeps shared track once, `faults.ts` checks the file before it is written, all pure, and `paths.ts` reads the way a railway says its trains go, for those with `paths` in `feeds.ts`
- `tools/climate/` typical weather by month near each airport, from Meteostat: `normals.ts` and `near.ts` are pure functions with tests, `build.ts` runs it all.
  `shared/climate.ts` looks it up and has the warm and dry filters. The site serves it at the address in `/data/climate.json`, the app has it in the same file as its flights, and only Explore shows it
- `tools/ship/` which files the iPhone app is made of (`parts.ts`), and so which simulator run a commit needs (`pull.ts`) and whether main has a
  new version for TestFlight (`plan.ts`, `ship.ts`)
- `data/` hotels and regions. `hotels.json`, `regions.json`, `hotel-regions.json`,
  `region-ids.json` (every region id ever given, so links keep working) and `meta.json` are
  generated: never edit them. `four-seasons.json`, `rosewood.json`, `auberge.json`, `one-hotels.json`,
  `extra.json` (missing hotels, corrections) and `travel-regions.json` are kept by hand.
  `flights.json`, `airports.json`, `trains/` (one file a source) and `stations.json` (the town of each
  station), `tracks.json` (the railways, for the map) and `climate.json` are generated too. `airlines.json` is kept by hand: airline names, which ones are
  sold as another, which codes aren't passenger airlines, how to tell freight, and who is in which alliance (when one changes, check the alliance's own site)
- `shared/` code used by both the site and the data build, such as the chain list
- `docs/` the README's screenshots, 1280x800 and 390x844 at double size, with no hotel open so that none of Google's photos are in them
- `scripts/` `setup-repo.sh` applies and prints the GitHub settings; `ios-flows.sh` runs the app's simulator tests on GitHub, and again if the simulator hangs; `worker-keys.sh` asks the maintainer for the server's keys

## Design and plan

The design, plan and decision log are kept outside this repository, in the
maintainer's notes. If your workspace has them (its own CLAUDE.md says
where), read them before changing behaviour and write new decisions back
there, not into this repo.

## Rules

- **Nothing that can bill.** No backend, API keys, paid map or places API,
  larger runners or cloud accounts. Ask the maintainer before adding any
  service.
  The one exception, which the maintainer approved: Google's rating and photos panel (`shared/google.ts`). Its
  key is public and capped in Google Cloud at 300 requests a day, inside the free amount. Never
  raise the cap, turn on another Google API or store what the panel shows.
- **The paid site stays off until the maintainer says so.** That is two switches: `PINPOINTS_PAID=1` when building and
  `BILLING_MODE` (`off`, `test`, `live`) on the Worker. The live Worker runs with both on, for invited people only: `OPEN_TO_EVERYONE` lets
  everyone sign in, and `OPEN_TO_APP` everyone in the iPhone app alone, for Apple's review. `FREE_MAP` shows the map to everyone, with what `shared/pro.ts` lists for those who pay. `INCLUDED_PRO` gives Pro to people whose Vacation Price Tracker plan includes it (`worker/src/billing/included.ts`), after both privacy policies cover it. Turning any of them on takes the maintainer's own yes. The invited and the people who never pay are secrets (`TEST_PEOPLE`, `FREE_PEOPLE`): never write their addresses in the repo, a PR or a log. Never write a price in the code: the page and the checkout read
  it from Stripe. The website sells in the US only: `SELL_IN_EUROPE` on the Worker adds the EU and UK, and stays off until the maintainer says so (`worker/src/billing/places.ts`). Never put a secret key in the repo, a PR or a log. The public ones that every copy of the app or page contains are in the workflows and `worker/*.jsonc`. The shared rules for the four apps are in the maintainer's notes.
- **In the app, paying comes first and signing in is only offered after,** because Apple doesn't let an app insist on an account.
  Its prices come from the App Store, and it never links to paying on the website. RevenueCat's package stays on version 11: 12 needs
  Swift Package Manager, and the app uses CocoaPods.
- **The paid site checks the page, not the data.** `/data/`, `/support`, `/privacy` and `/terms` stay open to everyone.
- **No hotel or airline logos.** Chains and airlines appear as text names, and the "not affiliated"
  note stays on the site. `shared/logos.ts` has a switch per chain, all off. Turn one on
  only with that chain's written permission.
- **The list never depends on the map.** It has to work when the tiles, WebGL or `map.ts` fail.
- **Where the phone is stays on the phone.** The app asks only after a tap on "Hotels near me" and only while it is open. Never send, log or keep the position.
- **What someone saves stays on their phone, or on the site in their browser,** and is never sent to us. The only copies are in the phone's normal backups. Only an address, a name, a line under it, a hotel's spot, the airport's list or the hotel programs it was saved with and when are kept.
- **The app works with no connection.** The hotels, flights and trains each ship inside it as one file (`shared/pack.ts`), and the site serves newer ones
  at the address in `/data/app.json`. Raise `FORMAT` when an older app could no longer read it.
- **Italy, Greece and Brightline trains stay out of the app,** because they state no license and the App Store can ask for one. `WITHOUT_LICENSE` in `tools/site/paid.ts` lists them, for the app and the paid site.
- **An open hotel never depends on Google.** Its card has to be whole when the panel is blocked or the
  day's limit is used up.
- **`web/e2e/atlas/` is a made-up map with answers worked out by hand** (`expected.json`), and proposed examples of what Pinpoints and Vacation Price Tracker will send each other
  (`contract.json`, for both apps' tests). Never write either from the code's own answers.
- **Browser tests use `web/e2e/data/`,** a small fixed copy of the data, and never the network.
- **Keep the `noindex` tag** in `web/index.html`, `web/support.html`, `web/privacy.html`, `web/terms.html` and `web/404.html` until the maintainer says the
  site is ready to share.
- **Every data source is listed in `NOTICE.md`** with its license and credit,
  and credited on the site where its terms ask for it. Ask before adding one.
- **Not planned:** prices, accounts and ads. Airline routes were out of v1; the maintainer approved
  adding them on 2026-12-29.
- **Flights are ones that were tracked,** never a schedule. Show a route only by the rule in
  `shared/flights.ts`, count regional airlines as the airline that sells the flight, and never fill gaps with
  older government data. A flight time is the time in the air of flights seen at both ends, so never call it a scheduled one. Hotels must work whatever state the flight data is in.
- **Trains are the published timetable** of one ordinary week. Each source keeps its own file and terms, so never
  combine two in `data/`. A source that fails keeps its last good file. South Korea's is a file nobody updates: every
  result from it shows its date. Never use a key found in somebody else's code. Austria isn't in yet.
  A place we have no timetable for says so, and never that it has no trains.
- **Typical weather is an average of 1991 to 2020,** never a forecast. A figure no station near an airport has is unknown, never zero, and never passes
  a filter. It doesn't refresh itself: run `npm run climate` by hand after airports are added. Hotels, flights and trains must work without it.
- **Data refreshes itself.** `.github/workflows/data.yml` rebuilds `data/` every Monday and
  pushes to `main` with a deploy key that only the `data-refresh` environment holds. It
  commits nothing if a chain loses more than 10% of its hotels. Don't put that key anywhere
  a pull request can reach. `.github/workflows/flights.yml` does the same for flights every Tuesday,
  with its own checks, and `trains.yml` for trains every Wednesday (Switzerland on Saturdays too, as its terms ask). When
  the flight one stops on a code in no list, look the airline up and add it to
  `data/airlines.json`.
- **Deploys go through CI.** `.github/workflows/deploy.yml` publishes to Pages
  after CI passes on `main`. A commit that passed goes live even while newer ones are still being checked, and
  never on top of a newer one (`scripts/deploy-turn.sh`).
- **Secrets stay away from pull requests.** The repo is public, so anyone can
  open a PR from a fork. Never check out or run PR code under
  `pull_request_target`, and keep each workflow's `permissions` minimal.

## Commits and PRs

Conventional Commits, everywhere: commit subjects and PR titles.

- Form: `type(scope): summary`, imperative, lower case after the colon, no
  trailing period. Breaking changes add `!` before the colon.
- Types: `feat`, `fix`, `docs`, `refactor`, `perf`, `test`, `build`, `ci`,
  `chore`, `revert`.
- Scopes (optional): `web`, `mobile`, `data`, `tools`, `deps`, `deps-dev` (Dependabot
  uses the last two).
- PRs are squash-merged and the PR title becomes the commit on `main`, so the
  PR title is the one that must be right. The `Conventional PR title` check
  enforces it.
- **Every PR that changes anything a person can see has before and after
  screenshots in its description.** Take both from the same view with the same
  crop: `main` for before, the branch for after. Phone width (390x844) at
  least, plus desktop if the layout differs. Say which data the shots use.
  Keep all review images on the shared `pr-screenshots` branch in a folder
  named for the PR number. Embed the images in the PR body and verify that each
  link loads. Preserve other PRs' folders when pushing. For a PR from a fork, a
  maintainer copies the attached images into that folder and updates the links
  before merge. Keep the branch and images after merging so the comparisons
  still work. A PR with no visible change says "No visible change" under Before
  and after. A PR without either isn't ready to merge.
- **PR descriptions follow `.github/pull_request_template.md`**, which is shared
  with tiny-transit, showbook and vacation-price-tracker (change it in all of
  them together). Fill in every section, including Decisions: what the user
  decided and what the agent decided. `gh pr create --body` and the API skip
  the template, so write those sections yourself.
- **Review gate before merging.** Have an independent subagent that did not
  author the changes review the diff for correctness, scope, missing cases,
  regressions, tests, performance and security. The reviewer posts a
  `## Peer review` comment with a verdict and the reviewed head SHA. Use P0,
  P1, P2 and P3 headings, with a file, line and recommended fix for each
  finding. Write "None" under empty headings.
- The main agent fixes accepted findings on the PR branch and pushes them.
  It posts a `## Review response` naming the head SHA and marking each finding
  Addressed with the fix commit or Rejected with a reason. A rejected P0 or
  P1 blocks the merge until Ethan agrees. Send revisions and any disputed
  findings back to the independent reviewer. Repeat until approved.
- **The iPhone's simulator run may still be going when a PR merges,** as the maintainer decided on 2026-12-30, once every
  other check has passed. One that has already failed still blocks. Every flow has to pass before each TestFlight upload.
- Recheck the exact head and CI before merging. Any new push, including a
  CI fix, needs another review and response. When authorized to merge,
  use an admin squash merge of the approved head through the PR after
  checks pass. Pin the merge to the reviewed commit with
  `gh pr merge <number> --admin --squash --match-head-commit <approved-sha> --subject "<PR title> (#<number>)"`.
  The subject matters: a PR with one commit would otherwise take that commit's
  message instead of the PR title.
  Never push changes directly to `main`. These rules also apply to external
  PRs, where the main agent starts the review and responds.

## Commands

```bash
npm ci
npm run dev         # the site at http://localhost:5173
npm run typecheck
npm test            # Vitest
npm run e2e         # Playwright, against the built site: Chromium, WebKit (Safari) and Firefox
npm run build       # web/dist
node tools/site/baseline.ts   # how much a first visit downloads and how long its first answer takes, after a build
npm run globes      # redraw the globes of the app's start screens, after a build (needs the network)
npm run data        # rebuild data/ (about 5 minutes and 700 MB of downloads into .cache/)
npm run flights:day -- 2026-12-20 .cache/flights/legs   # read one day of flights (4 GB, not stored)
npm run trains      # rebuild the train data (about 5 minutes and 1.5 GB; --only de,fr for some of it)
npm run tracks      # find the railways that new trains run on (about 5 minutes; -- --all for every train)
npm run flights     # rebuild the flight data from those days (--plan lists the ones it needs, --again all four weeks)
(cd mobile && npm ci && npm run typecheck && npm run bundle)   # check the iPhone app without a Mac
(cd mobile && npm run ios)   # run it in a simulator (needs a Mac with Xcode)
npm run climate     # rebuild the typical weather (about 2 minutes and 700 MB the first time)
npm run dev:worker  # the paid site with its server at http://localhost:8787 (keys, BILLING_MODE=test, BILLING_SERVER and TEST_PEOPLE=* in worker/.dev.vars)
scripts/setup-repo.sh --check   # print the GitHub settings (needs an admin gh login)
```

`.github/workflows/ios.yml` opens the app in a simulator and keeps screenshots. A PR that changes the app gets one look at each tab, and one that changes the tests every flow. The flows (`mobile/e2e/`) are shared out over six simulators, one more than GitHub runs at once for a free account: a new one needs a part in `tools/ship/parts.ts`. The app is compiled only when its native parts change; otherwise `scripts/ios-refresh.sh` puts the new code in the last one.
`ios-upgrade.yml` takes an older app with something saved through a lost connection, an interrupted download, a damaged file and an update, when the code that keeps files on the phone changes.
`testflight.yml` sends a build to TestFlight, to the internal group only, whenever a merge to `main` changes the app, CI has passed and so has every simulator flow. It
raises the version from the commit subjects, and its `mobile-v*` tag is the record of it. `tools/ship/` decides. Set a version by hand, such as 1.0.0,
in `mobile/package.json`. It can still be started from the Actions tab, and only there with subscriptions on. `dry_run` signs without uploading.

CI (`.github/workflows/ci.yml`) runs typecheck and tests, the build, the
Playwright tests and actionlint on every PR and on pushes to `main`. Node 26
(`.nvmrc`). On a machine with its own Chromium, set
`PW_CHROMIUM=/path/to/chromium` instead of running `playwright install`.
