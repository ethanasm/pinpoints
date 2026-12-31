import { expect, it } from "vitest";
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
