import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { expect, test } from "vitest";
import { ASIDE, aside, git, imports, needs, newLook, parts } from "./parts.ts";

test("what a file loads is found, and its types are not", () => {
  expect(imports(`import { a, type B } from "./a.ts";\nimport type { C } from "./c.ts";\nimport {\n  d,\n} from "../d.ts";\nexport { e } from "./e.tsx";\nimport "./f.css";\nimport g from "react";\nconst h = require("../h.png") as number; await import("./i.ts");`))
    .toEqual(["./a.ts", "../d.ts", "./e.tsx", "./f.css", "../h.png", "./i.ts"]);
});

test("the app is made of its own folder, what that loads, and never data/", () => {
  const files = parts();
  for (const file of ["mobile/app.config.ts", "mobile/package-lock.json", "shared/pack.ts", "tools/site/pack.ts", "web/src/data.ts", "web/src/flights/page.ts"]) expect(files).toContain(file);
  for (const file of files) expect(existsSync(join(import.meta.dirname, "../..", file))).toBe(true);
  expect(files.filter((file) => aside(file) || file.startsWith("data/") || file.startsWith("worker/") || file.endsWith(".css"))).toEqual([]);
});

test("a pull request gets the simulator run that it needs", () => {
  const app = ["mobile/src/ui.tsx", "web/src/data.ts"];
  expect(needs(["web/src/start.tsx", "worker/gate.ts", "data/hotels.json"], app)).toBeNull();
  expect(needs(["mobile/src/ui.test.ts", "mobile/README.md"], app)).toBeNull();
  expect(needs(["web/src/start.tsx", "web/src/data.ts"], app)).toBe("each tab");
  expect(needs(["mobile/src/gone.tsx"], app)).toBe("each tab");
  expect(needs(["web/src/data.ts", "mobile/e2e/near.yaml"], app)).toBe("every flow");
  expect(needs([".github/workflows/ios.yml"], app)).toBe("every flow");
  expect(needs(["scripts/ios-refresh.sh"], app)).toBe("every flow");
  expect(needs(["scripts/ios-sim-prep.sh"], app)).toBe("every flow");
  expect(needs(["scripts/ios-slim-services.txt"], app)).toBe("every flow");
});

test("a change to the new look alone is tried in a simulator, and makes no new version for people", () => {
  const app = parts();
  expect(needs(["mobile/src/theme.next.ts", "mobile/assets/icon.next.png", "shared/look.next.ts"], app)).toBeNull();
  for (const file of ["shared/look.next.ts", "mobile/src/theme.next.ts", "mobile/assets/globes/hotels.next.webp", "mobile/metro.config.js", "web/src/basemap.next.ts", "mobile/e2e/look/journey.yaml", "mobile/src/place.tsx", "mobile/src/list.ts", "mobile/app/(tabs)/flights/hotels.tsx", "mobile/app/(tabs)/saved/near.tsx", "mobile/app/(tabs)/saved/index.tsx", "mobile/app/(tabs)/flights/show.tsx"]) expect(newLook([file], app)).toBe(true);
  // The site's own, and what has no second version.
  expect(newLook(["web/src/icons.next.tsx", "web/src/style.next.css", "mobile/src/theme.ts"], app)).toBe(false);
});

test("no file of the app's new look asks for itself", () => {
  const app = parts();
  for (const file of git("ls-files", "mobile", "shared", "web/src").filter((f) => /\.next\.tsx?$/.test(f) && newLook([f], app))) {
    const own = `./${basename(file).replace(".next.", ".")}`;
    // `././` is the one it replaces (mobile/metro.config.js).
    expect(imports(readFileSync(join(import.meta.dirname, "../..", file), "utf8")), file).not.toContain(own);
  }
});

test("what makes a new version for people leaves out the same files", () => {
  expect(git("ls-files", "mobile", ...ASIDE)).toEqual(git("ls-files", "mobile").filter((file) => !aside(file)));
  expect(git("ls-files", "mobile", ...ASIDE)).not.toContain("mobile/src/theme.next.ts");
});
