import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

const isCI = !!process.env.CI;

// Runs against the production build, at phone and desktop size. No network beyond localhost.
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
    baseURL: "http://localhost:5180",
    trace: isCI ? "on-all-retries" : "off",
    screenshot: "only-on-failure",
    // For machines with their own Chromium (cloud sessions): PW_CHROMIUM=/path/to/chromium.
    // Software WebGL, for the map.
    launchOptions: { args: ["--enable-unsafe-swiftshader"], ...(process.env.PW_CHROMIUM && { executablePath: process.env.PW_CHROMIUM }) },
  },
  projects: [
    {
      name: "phone",
      use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
    },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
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
