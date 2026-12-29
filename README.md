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
```

## Deploys

Every push to `main` runs CI. When it passes, `.github/workflows/deploy.yml`
publishes `web/dist` to GitHub Pages.

The repo's settings (ruleset, merge options, Pages, deploy key) are applied by
`scripts/setup-repo.sh`; `scripts/setup-repo.sh --check` prints them.
