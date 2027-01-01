// Draws the still globes behind the app's start screens, from the site's own on a phone: `npm run globes`, after `npm run build`.
// Run it after changing what the globe looks like. With PINPOINTS_NEXT=1, for both commands, it draws those of the new look. Needs the network and a Chromium (PW_CHROMIUM, as for the browser tests).
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { preview } from "vite";
import { NEXT } from "./next.ts";

const root = join(import.meta.dirname, "../..");
/** An iPhone Pro Max, whose picture is large enough for every phone. mobile/src/night.tsx puts it in the same spot. */
const PHONE = { width: 430, height: 932 };
const CLIP = { x: 0, y: 529, width: 430, height: PHONE.height - 529 };

const server = await preview({ root: join(root, "web"), preview: { port: 0 } });
const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM && { executablePath: process.env.PW_CHROMIUM }), args: ["--enable-unsafe-swiftshader"] });
try {
  // Reduced motion, so that the globe doesn't turn.
  const tab = await browser.newPage({ viewport: PHONE, deviceScaleFactor: 3, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  for (const [name, path] of [["hotels", "/?hotels"], ["flights", "/?fly"], ["trains", "/?train"]] as const) {
    await tab.goto(new URL(path, server.resolvedUrls!.local[0]).href);
    await tab.waitForLoadState("networkidle");
    // Only the globe, with nothing around it: its top has to run into the plain ground of the app.
    await tab.addStyleTag({ content: "main.start, .nav, .halo { visibility: hidden !important } html, body, body * { background: transparent !important }" });
    await tab.waitForTimeout(4000);
    const png = await tab.screenshot({ clip: CLIP, omitBackground: true });
    // Playwright can't write WebP, but the page can. A string, because it runs there.
    const image = await tab.evaluate(`(async () => {
      const picture = await createImageBitmap(await (await fetch("data:image/png;base64,${png.toString("base64")}")).blob());
      const canvas = Object.assign(document.createElement("canvas"), { width: picture.width, height: picture.height });
      canvas.getContext("2d").drawImage(picture, 0, 0);
      return canvas.toDataURL("image/webp", 0.82);
    })()`) as string;
    const bytes = Buffer.from(image.slice(image.indexOf(",") + 1), "base64");
    await writeFile(join(root, "mobile/assets/globes", `${name}${NEXT ? ".next" : ""}.webp`), bytes);
    console.log(name, bytes.length);
  }
} finally {
  await browser.close();
  await server.close();
}
