import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

const isCI = !!process.env.CI;

// For machines with their own Chromium (cloud sessions): PW_CHROMIUM=/path/to/chromium.
// Software WebGL, for the map.
const chromium = { args: ["--enable-unsafe-swiftshader"], ...(process.env.PW_CHROMIUM && { executablePath: process.env.PW_CHROMIUM }) };

// Runs against the production build, at phone and desktop size, in all three browser engines. No network beyond localhost.
export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts", // not *.spec.ts, so `vitest run` does not pick it up
  timeout: 30_000,
  fullyParallel: true,
  forbidOnly: isCI,
  // GitHub's machines have four cores. Playwright would use two of them.
  workers: isCI ? 4 : undefined,
  retries: isCI ? 2 : 0,
  reporter: isCI ? [["list"], ["html", { open: "never", outputFolder: "../playwright-report" }]] : [["list"]],
  outputDir: "../test-results",
  use: {
    baseURL: "http://localhost:5180",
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
    // It draws the map on the processor, and with more than two at a time the map tests run out of time.
    { name: "firefox-desktop", workers: 2, use: { ...devices["Desktop Firefox"], viewport: { width: 1440, height: 900 }, headless: !isCI, launchOptions: { firefoxUserPrefs: { "webgl.force-enabled": true } } } },
  ],
  webServer: {
    // Built from the small fixed set in e2e/data/, into its own folder so it is never deployed.
    command: "npx vite build --outDir dist-e2e && npx vite preview --outDir dist-e2e --port 5180 --strictPort",
    env: { PINPOINTS_DATA: join(import.meta.dirname, "e2e/data"), PINPOINTS_GOOGLE_KEY: "test-key" },
    cwd: import.meta.dirname,
    url: "http://localhost:5180",
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
