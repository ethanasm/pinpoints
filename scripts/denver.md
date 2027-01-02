# Profile opening Denver from San Francisco

Use Node 26 and the repo's Playwright Chromium. Run this separately from CI, on a quiet host. It serves only built files through request interception, blocks external requests including map tiles and uses no account. Each sample opens Explore at SFO in a fresh context, focuses Denver, waits 1.5 seconds, presses Enter, observes the card and presses Escape. It uses 390×844 touch emulation and 1440×900 desktop, both with reduced motion and device scale 1.

## Compare builds

Build both revisions with the same local flags and dependencies for each checkout. For example, run these commands from the current checkout with the pre-#112 checkout at the indicated path. Run npm ci in each checkout first. Use the same packed data in both builds.

~~~sh
export BEFORE=.claude/worktrees/before-112
git worktree add --detach "$BEFORE" bcfd5c1fa02fd17158295765cf626e9488410b31
(cd "$BEFORE" && npm ci && PINPOINTS_NEXT=1 npm run build -- --outDir dist-e2e-denver)
PINPOINTS_NEXT=1 npm run build -- --outDir dist-e2e-denver
npx playwright install chromium
export OUT=$(mktemp -d)
export OLD="$BEFORE/web/dist-e2e-denver"
export NEW=web/dist-e2e-denver
RUNS=5 node scripts/denver.mjs "$OLD" "$NEW" > "$OUT/software.jsonl"
RUNS=2 RENDERER=off node scripts/denver.mjs "$OLD" "$NEW" > "$OUT/list.jsonl"
~~~

Set PW_CHROMIUM to use a specific browser executable. For an accelerated run, use a machine with a working GPU and desktop. Verify hardware acceleration in Chromium and check the reported renderer before accepting results. A renderer string alone cannot prove acceleration. Do not pool the three modes.

~~~sh
HEADED=1 RENDERER=accelerated RUNS=5 node scripts/denver.mjs "$OLD" "$NEW" > "$OUT/gpu.jsonl"
~~~

## Read the samples

Each JSON line identifies the zero-based build argument, run, width, engine and renderer. Build order reverses on even runs. The runner checks the versioned routes path, rendered list count, heading and renderer for comparable inputs. Check the revisions and route data independently if the build process has changed. It exits nonzero for lost Denver focus, failed return to the row, page errors or invalid setup. Discard partial runs.

- Compare medians and ranges within each width and mode. Use at least 30 samples per cell for percentiles. Keep cold starts and repeat selections separate.
- `events` contains Chromium Event Timing for the Enter keydown, in ms. Duration includes input delay, processing and time to next paint, rounded by the browser. Entries below 16 ms may be absent. An empty list means unavailable. This lab sample is not field INP.
- `frame` measures from the keyboard event timestamp to the second animation frame after detecting the card. It approximates visual readiness. The map may still be redrawing.
- `tasks` contains start offsets from the input and whole durations in ms for long tasks overlapping the interval through one second after the frame. `worst` includes tasks already running when input arrived. `worstAfter` only includes tasks that started at or after input. Zero means no qualifying task was observed.

## Capture a diagnostic trace

~~~sh
mkdir "$OUT/trace"
TRACE_DIR="$OUT/trace" RUNS=1 node scripts/denver.mjs "$OLD" "$NEW" > "$OUT/traced.jsonl"
~~~

Tracing adds overhead. Keep these results separate. Only the first run per build and width is traced. Use an empty directory for each invocation. Open the compressed traces locally in Chromium DevTools Performance. Look for denver-input, denver-card-frame and the subsequent main-thread animation callbacks. Inspect the render stack separately from worker activity. Keep raw traces private.
