# Contributing

Pinpoints is a personal project. Issues and small pull requests are welcome;
for anything bigger, open an issue first so we can agree on it before you
spend the time.

## Running it

Node 26 (`.nvmrc`). No API keys are needed.

```bash
npm ci
npm run dev           # the site
npm run typecheck
npm test
npm run e2e           # Playwright, phone and desktop
```

## Pull requests

- PR titles follow [Conventional Commits](https://www.conventionalcommits.org/):
  `type(scope): summary`, for example `fix(web): keep the list open on
  rotate`. Types: `feat`, `fix`, `docs`, `refactor`, `perf`, `test`, `build`,
  `ci`, `chore`, `revert`. Scopes: `web`, `data`, `tools`. PRs are
  squash-merged, so the title becomes the commit, and a check enforces it.
- Typecheck, unit tests and the Playwright tests must pass. CI runs them on
  every PR.
- Any visible change needs before and after screenshots in the PR description
  (same view and crop, phone width at least). The PR template has a table for
  them; write "No visible change" otherwise.
- Don't add third-party imagery, logos or data. If a change needs new data,
  say where it comes from and under what terms, and list it in
  [`NOTICE.md`](NOTICE.md).

The code is under the [PolyForm Shield License](LICENSE), which rules out
competing products. By sending a pull request, you let Ethan Smith use, change,
share, sell and relicense your contribution, in Pinpoints or anything made from
it, without payment and for good. You keep your copyright. Identify material from other sources and keep
its terms and attribution in [NOTICE.md](NOTICE.md).
