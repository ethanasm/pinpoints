import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { expect, test } from "vitest";
import { ASIDE, aside, git, imports, needs, parts } from "./parts.ts";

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

test("the new look is part of the app, and the site's own is not", () => {
  const app = parts();
  for (const file of ["shared/look.next.ts", "mobile/src/theme.next.ts", "mobile/src/side/ends.next.tsx", "mobile/assets/icon.next.png"]) {
    expect(app).toContain(file);
    expect(needs([file], app)).toBe("each tab");
  }
  expect(needs(["web/src/icons.next.tsx", "web/src/style.next.css"], app)).toBeNull();
});

test("no file of the app's new look asks for itself", () => {
  const app = parts();
  for (const file of app.filter((f) => /\.next\.tsx?$/.test(f))) {
    const own = `./${basename(file).replace(".next.", ".")}`;
    // `././` is the one it replaces (mobile/metro.config.js).
    expect(imports(readFileSync(join(import.meta.dirname, "../..", file), "utf8")), file).not.toContain(own);
  }
});

test("what makes a new version for people leaves out the same files", () => {
  expect(git("ls-files", "mobile", ...ASIDE)).toEqual(git("ls-files", "mobile").filter((file) => !aside(file)));
});
