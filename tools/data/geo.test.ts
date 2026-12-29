import { expect, test } from "vitest";
import { iso } from "./geo.ts";

test("Overture's private country codes become ISO ones, or leave the address to say", () => {
  expect(["FR", "XK", "XW", "XS"].map(iso)).toEqual(["FR", "XK", "PS", "BQ"]);
  expect(iso("XH")).toBeUndefined();
});
