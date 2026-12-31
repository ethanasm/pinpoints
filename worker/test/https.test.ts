import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { secured } from "../src/https.ts";
import worker from "../src/index.ts";

it("sends http to https, with the rest of the address kept", () => {
  expect(secured("http://pinpoints.ethanasm.me/?in=tuscany&chains=hyatt")).toBe("https://pinpoints.ethanasm.me/?in=tuscany&chains=hyatt");
  expect(secured("https://pinpoints.ethanasm.me/")).toBeNull();
  expect(secured("http://localhost:8787/")).toBeNull();
  expect(secured("http://127.0.0.1:8787/api/account")).toBeNull();
  expect(secured("http://anna.localhost:8787/")).toBeNull();
  expect(secured("http://[::1]:8787/")).toBeNull();
  expect(secured("http://localhost.example.com/")).toBe("https://localhost.example.com/");
});

it("does so before a sign-in starts", async () => {
  const answer = await worker.fetch(new Request("http://pinpoints.ethanasm.me/api/auth/google"), {} as never, { waitUntil: () => {} });
  expect(answer.status).toBe(308);
  expect(answer.headers.get("location")).toBe("https://pinpoints.ethanasm.me/api/auth/google");
  expect(answer.headers.get("set-cookie")).toBeNull();
});

it("serves a 404 page for unknown paths, and plain 404 for unknown /api routes", async () => {
  const wrangler = readFileSync(join(import.meta.dirname, "../wrangler.jsonc"), "utf8");
  expect(wrangler).toContain('"not_found_handling": "404-page"');
  const assets = vi.fn(async () => new Response("<h1>Page not found</h1>", { status: 404 }));
  const api = await worker.fetch(new Request("https://pinpoints.ethanasm.me/api/nonexistent"), { ASSETS: { fetch: assets } } as never, { waitUntil: () => {} });
  expect(api.status).toBe(404);
  expect(await api.text()).toBe("");
  expect(assets).not.toHaveBeenCalled();
  const page = await worker.fetch(new Request("https://pinpoints.ethanasm.me/nonexistent-route-qa"), { ASSETS: { fetch: assets } } as never, { waitUntil: () => {} });
  expect(page.status).toBe(404);
  expect(await page.text()).toContain("Page not found");
  expect(assets).toHaveBeenCalledTimes(1);
});
