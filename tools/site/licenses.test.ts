import { expect, test } from "vitest";
import { packagesIn, together } from "./licenses.ts";

test("packages are found by where their code is, also inside one another", () => {
  expect([...packagesIn([
    "../../../../mobile/node_modules/react/index.js",
    "/home/me/pinpoints/mobile/node_modules/@turf/meta/dist/index.js",
    "../../mobile/node_modules/expo/node_modules/@expo/cli/build/require.js",
    "../../../../mobile/src/ui.tsx",
    "/node_modules/expo-router/build/index.js",
    "__prelude__",
  ])]).toEqual([
    ["react", "node_modules/react"],
    ["@turf/meta", "node_modules/@turf/meta"],
    ["@expo/cli", "node_modules/expo/node_modules/@expo/cli"],
    ["expo-router", "node_modules/expo-router"],
  ]);
});

test("the same text is kept once, and a different copyright line is a different text", () => {
  expect(together([["b", "MIT\r\n\r\nCopyright B\n"], ["c", "MIT\n\nCopyright C"], ["a", "MIT\n\nCopyright B"], ["a", "MIT\n\nCopyright B"]])).toEqual([
    { names: ["a", "b"], text: "MIT\n\nCopyright B" },
    { names: ["c"], text: "MIT\n\nCopyright C" },
  ]);
});
