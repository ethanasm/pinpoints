// Local production builds, served entirely from disk by Playwright. See denver.md.
import { chromium } from "@playwright/test";
import { readdirSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { gzipSync } from "node:zlib";

const roots = process.argv.slice(2);
const runs = Number(process.env.RUNS ?? 5);
const mode = process.env.RENDERER ?? "software";
if (!roots.length || !Number.isSafeInteger(runs) || runs < 1 || !["software", "accelerated", "off"].includes(mode)) {
  throw Error("Usage: RUNS=5 RENDERER=software node scripts/denver.mjs <dist> [<other-dist> ...]");
}
const origin = "http://127.0.0.1:4173";
const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".json": "application/json", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
const builds = roots.map((root, index) => {
  const files = new Map();
  for (const file of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue;
    const path = resolve(file.parentPath, file.name);
    files.set(path.slice(resolve(root).length).replaceAll("\\", "/"), path);
  }
  if (!files.has("/index.html")) throw Error("Missing index.html in " + root);
  const flights = [...files.keys()].filter(path => /^\/data\/flights-[^/]+\/routes\.json$/.test(path));
  if (flights.length !== 1) throw Error("Expected one packed route dataset in " + root);
  return { index, files, routes: flights[0] };
});
if (new Set(builds.map(build => build.routes)).size !== 1) throw Error("Route datasets differ");
const controls = new Map();

// Run inside the page, before the app starts. Record the input timestamp before the app handles it.
function observe(off) {
  if (off) {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.includes("webgl") ? null : get.call(this, type, ...args);
    };
  }
  const data = window.sample = { tasks: [], events: [] };
  const drains = [];
  function record(options, consume) {
    const observer = new PerformanceObserver(list => list.getEntries().forEach(consume));
    observer.observe(options);
    drains.push(() => observer.takeRecords().forEach(consume));
  }
  data.drain = () => drains.forEach(drain => drain());
  record({ type: "longtask" }, e => data.tasks.push([e.startTime, e.duration]));
  record({ type: "event", durationThreshold: 16 }, e => {
    if (e.name === "keydown" && Math.abs(e.startTime - data.start) < 2) {
      data.events.push({ duration: e.duration, delay: e.processingStart - e.startTime, handler: e.processingEnd - e.processingStart });
    }
  });
  document.addEventListener("keydown", e => {
    if (e.key !== "Enter" || data.start !== undefined) return;
    data.start = e.timeStamp;
    performance.mark("denver-input");
    requestAnimationFrame(function card() {
      if (!document.querySelector(".card h2")) return requestAnimationFrame(card);
      requestAnimationFrame(() => {
        data.frame = performance.now() - data.start;
        performance.mark("denver-card-frame");
      });
    });
  }, true);
}

async function measure(browser, build, width, height, run) {
  const context = await browser.newContext({
    viewport: { width, height }, reducedMotion: "reduce", colorScheme: "light",
    deviceScaleFactor: 1, hasTouch: width < 700, isMobile: width < 700, serviceWorkers: "block",
  });
  try {
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      const path = build.files.get(url.pathname === "/" ? "/index.html" : url.pathname);
      if (!path) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ path, contentType: types[extname(path)] });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(observe, mode === "off");
    await page.goto(origin + "/?explore=SFO", { waitUntil: "domcontentloaded" });
    const row = page.locator('.panel .list [data-place="DEN"]').first();
    await row.waitFor();
    await page.evaluate(() => document.fonts.ready);
    await row.focus();
    await page.waitForTimeout(1500);
    const setup = await page.evaluate(() => {
      const canvas = document.querySelector(".maplibregl-canvas");
      const gl = canvas?.getContext("webgl2");
      const ext = gl?.getExtension("WEBGL_debug_renderer_info");
      return {
        renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null,
        rows: document.querySelectorAll(".panel .list [data-place]").length,
        title: document.querySelector(".title h1")?.innerText,
      };
    });
    const software = /swiftshader|llvmpipe|software|lavapipe|softpipe|basic render|warp renderer/i;
    if (mode === "off" ? setup.renderer : !setup.renderer || software.test(setup.renderer) !== (mode === "software")) {
      throw Error("Requested " + mode + ", observed " + setup.renderer);
    }
    const signature = JSON.stringify(setup);
    if (controls.has(width) && controls.get(width) !== signature) throw Error("Map controls changed: " + signature);
    controls.set(width, signature);
    const trace = process.env.TRACE_DIR && run === 1;
    const cdp = await context.newCDPSession(page);
    const chunks = [];
    if (trace) {
      cdp.on("Tracing.dataCollected", ({ value }) => value.forEach(event => chunks.push(event)));
      await cdp.send("Tracing.start", { categories: "devtools.timeline,blink.user_timing,v8.execute,disabled-by-default-v8.cpu_profiler" });
      await page.waitForTimeout(750);
    }
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => window.sample.frame !== undefined, null, { polling: 100 });
    await page.waitForTimeout(1100);
    const result = await page.evaluate(() => {
      // A long frame can delay delivery of notifications past the timeout.
      window.sample.drain();
      const { tasks, events, start, frame } = window.sample;
      const after = tasks.filter(([t, ms]) => t + ms > start && t < start + frame + 1000);
      return {
        frame, events, tasks: after.map(([t, ms]) => [t - start, ms]),
        worst: Math.max(0, ...after.map(([, ms]) => ms)),
        worstAfter: Math.max(0, ...after.filter(([t]) => t >= start).map(([, ms]) => ms)),
        heading: document.querySelector(".card h2").innerText,
        cardFocus: document.activeElement.matches(".card h2"),
      };
    });
    if (trace) {
      const complete = new Promise(done => cdp.once("Tracing.tracingComplete", done));
      await cdp.send("Tracing.end");
      await complete;
      const name = 'denver-' + mode + '-' + build.index + '-' + width + '.json.gz';
      writeFileSync(join(process.env.TRACE_DIR, name), gzipSync(JSON.stringify({ traceEvents: chunks })), { flag: "wx" });
    }
    await page.keyboard.press("Escape");
    await page.waitForTimeout(350);
    const back = await row.evaluate(el => document.activeElement === el);
    console.log(JSON.stringify({ build: build.index, routes: build.routes, browser: browser.version(), run, width, height, mode, traced: !!trace, ...setup, ...result, back, errors }));
    if (!result.cardFocus || !result.heading.includes("Denver") || !back || errors.length) process.exitCode = 1;
  } finally {
    await context.close();
  }
}

const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM || undefined,
  headless: !process.env.HEADED,
  args: mode === "software" ? ["--enable-unsafe-swiftshader"] : [],
});
try {
  for (let run = 1; run <= runs; run++) {
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      for (const build of run % 2 ? builds : builds.toReversed()) await measure(browser, build, width, height, run);
    }
  }
} finally {
  await browser.close();
}
