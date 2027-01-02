import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

const isCI = !!process.env.CI;
/** The paid site is on the next one, the new look on the one after, and everything at once on the last: that look with Saved, paid. Set it to run the tests twice at once. */
const PORT = Number(process.env.E2E_PORT ?? 5180);

// For machines with their own Chromium (cloud sessions): PW_CHROMIUM=/path/to/chromium.
// Software WebGL, for the map.
const chromium = { args: ["--enable-unsafe-swiftshader"], ...(process.env.PW_CHROMIUM && { executablePath: process.env.PW_CHROMIUM }) };

/** Built from the small fixed set in e2e/data/, into its own folder so it is never deployed. */
const site = (port: number, folder: string, env: Record<string, string> = {}) => ({
  command: `npx vite build --outDir ${folder} && npx vite preview --outDir ${folder} --port ${port} --strictPort --bypass-lock`,
  env: { PINPOINTS_DATA: join(import.meta.dirname, "e2e/data"), PINPOINTS_TODAY: "2026-12-30", PINPOINTS_GOOGLE_KEY: "test-key", ...env },
  cwd: import.meta.dirname,
  url: `http://localhost:${port}`,
  reuseExistingServer: false,
  timeout: 60_000,
});

// Runs against the production build, at phone and desktop size, in all three browser engines. No network beyond localhost.
export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts", // not *.spec.ts, so `vitest run` does not pick it up
  timeout: 30_000,
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  reporter: isCI ? [["list"], ["html", { open: "never", outputFolder: "../playwright-report" }]] : [["list"]],
  outputDir: "../test-results",
  use: {
    baseURL: `http://localhost:${PORT}`,
    // The globe turns and the map flies, which would only make the tests wait. One that is about moving asks for it.
    contextOptions: { reducedMotion: "reduce" },
    trace: isCI ? "on-all-retries" : "off",
    screenshot: "only-on-failure",
  },
  // CI runs each of these on its own machine, listed in .github/workflows/ci.yml.
  projects: [
    {
      name: "phone",
      use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, launchOptions: chromium },
    },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, launchOptions: chromium } },
    // Playwright's own builds of the engines in Safari and Firefox, which aren't quite those browsers.
    { name: "webkit-phone", use: { ...devices["iPhone 15"], viewport: { width: 390, height: 844 } } },
    { name: "webkit-desktop", use: { ...devices["Desktop Safari"], viewport: { width: 1440, height: 900 } } },
    // Without a graphics card, Firefox only has WebGL in a window. CI gives it one on a virtual screen.
    { name: "firefox-desktop", use: { ...devices["Desktop Firefox"], viewport: { width: 1440, height: 900 }, headless: !isCI, launchOptions: { firefoxUserPrefs: { "webgl.force-enabled": true } } } },
  ],
  webServer: [site(PORT, `dist-e2e${PORT === 5180 ? "" : `-${PORT}`}`), site(PORT + 1, `dist-e2e-paid${PORT === 5180 ? "" : `-${PORT}`}`, { PINPOINTS_PAID: "1" }), site(PORT + 2, `dist-e2e-next${PORT === 5180 ? "" : `-${PORT}`}`, { PINPOINTS_NEXT: "1" }), site(PORT + 3, `dist-e2e-saved${PORT === 5180 ? "" : `-${PORT}`}`, { PINPOINTS_NEXT: "1", PINPOINTS_SAVED: "1", PINPOINTS_PAID: "1" }), site(PORT + 4, `dist-e2e-track${PORT === 5180 ? "" : `-${PORT}`}`, { PINPOINTS_NEXT: "1", PINPOINTS_TRACK: "1", PINPOINTS_SAVED: "1" })],
});
