# Pinpoints

A free map for finding hotels by region and loyalty program. Pick a place,
filter by chain or brand, and see what's there. It covers Marriott Bonvoy,
Hilton, Hyatt, IHG, Accor, Four Seasons and Rosewood.

It is a static site on GitHub Pages at https://pinpoints.ethanasm.me, with no
backend, accounts or API keys. The hotel data is free and refreshes weekly.

Pinpoints is not affiliated with, or endorsed by, any hotel company. See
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
npm run data        # rebuild data/ from the sources
```

## Data

`npm run data` merges several weekly [All The Places](https://www.alltheplaces.xyz/)
runs, because single runs have gaps, and fills in the Marriott brands they skip
from [Overture Maps](https://overturemaps.org/). Four Seasons and Rosewood are
checked by hand. Each hotel keeps the date a source last listed it.

A workflow does this every Monday and commits the result to `main`. If any
chain loses more than 10% of its hotels it fails and the last good data stays.
If the loss is real, run the workflow by hand with `accept_drop`.

## Deploys

Every push to `main` runs CI. When it passes, `.github/workflows/deploy.yml`
publishes `web/dist` to GitHub Pages.

The repo's settings (ruleset, merge options, Pages, deploy key) are applied by
`scripts/setup-repo.sh`; `scripts/setup-repo.sh --check` prints them.
