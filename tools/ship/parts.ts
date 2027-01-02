// What the iPhone app is made of, worked out from what its files load.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const root = join(import.meta.dirname, "../..");
export const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 }).split("\n").filter(Boolean);

const IMPORT = /(?:^|[\s;])(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?["'](\.[^"']+)["']|(?:import|require)\(\s*["'](\.[^"']+)["']\s*\)/g;

/** The files a file loads, as they are written. Types are left out, as they don't reach the app. */
export const imports = (code: string): string[] => [...code.matchAll(IMPORT)].map((m) => (m[1] ?? m[2])!);

/** Files of mobile/ that never reach a phone. The new look (X.next.ts, X.next.png) is in no build that people get. */
export const aside = (file: string): boolean => /^mobile\/e2e\/|\.test\.ts$|\.next\.\w+$|\.md$/.test(file);
/** The same for git. */
export const ASIDE = [":!mobile/e2e", ":!mobile/*.test.ts", ":!mobile/*.next.*", ":!mobile/*.md"];

/** The app with the new look, which only a simulator gets. ios.yml goes by its name. */
export const NEW_LOOK = ["light", "dark"].map((set) => ({ part: `the new look, ${set}`, flows: "look/look look/journey", set: `appearance ${set}` }));
/** What it has as well but only it leads to, or goes through more of, and its flows. */
const ONLY = /^mobile\/(?:e2e\/look\/|src\/(?:list|place|hotels|stage)\.tsx?$|app\/\(tabs\)\/(?:flights\/(?:hotels|show)|saved\/(?:near|index))\.tsx$)/;
/** Whether one of its files changed, or what puts them in. The site has some of its own, for files that the app doesn't load. */
export const newLook = (changed: string[], app: string[]): boolean =>
  changed.some((file) => file === "mobile/metro.config.js" || ONLY.test(file) || /^mobile\/.*\.next\.\w+$/.test(file) || (/\.next\.tsx?$/.test(file) && (file.startsWith("shared/") || app.includes(file.replace(".next.", ".")))));

/** Everything of the repository that the app is made of, without data/: the app fetches newer data itself. */
export function parts(): string[] {
  const found = new Set(git("ls-files", "mobile").filter((file) => !aside(file)));
  // What `npm run data` packs into the app is decided by code too.
  found.add("tools/site/app.ts");
  for (const file of found) {
    if (!/\.(ts|tsx|js)$/.test(file)) continue;
    for (const to of imports(readFileSync(join(root, file), "utf8"))) {
      const path = relative(root, join(root, dirname(file), to));
      const real = [path, `${path}.ts`, `${path}.tsx`].find((p) => /\.\w+$/.test(p) && existsSync(join(root, p)));
      if (real && !real.startsWith("data/")) found.add(real);
    }
  }
  return [...found].sort();
}

/**
 * Every flow in mobile/e2e/, shared out over machines that work at the same time. scripts/ios-flows.sh ends a try after
 * 17 minutes, and a slow machine takes 9 for `launch` and 5 for `near`, so nothing else fits beside those two.
 */
export const EVERY = [
  { part: "hotels", flows: "launch near" },
  { part: "flights and trains", flows: "flights trains" },
  { part: "subscribing", flows: "paid/pay", set: "appearance dark" },
  { part: "subscribing, largest text", flows: "paid/large", set: "content_size accessibility-extra-extra-extra-large" },
  { part: "dark mode", flows: "look/look saved", set: "appearance dark" },
  { part: "largest text", flows: "look/look", set: "content_size accessibility-extra-extra-extra-large" },
];

/** How the app is tested in a simulator. */
const TESTS = /^mobile\/e2e\/|^scripts\/ios-(?:flows|refresh|sim-prep)\.sh$|^scripts\/ios-slim-services\.txt$|^\.github\/workflows\/ios\.yml$|^tools\/ship\/(?:parts|pull)\.ts$/;

/** The simulator run a pull request needs: every flow when the tests themselves changed, a look at each tab when the app did. */
export function needs(changed: string[], app: string[]): "every flow" | "each tab" | null {
  if (changed.some((file) => TESTS.test(file))) return "every flow";
  // A file that is gone isn't among the app's any more, but in mobile/ it was.
  const made = new Set(app);
  return changed.some((file) => made.has(file) || (file.startsWith("mobile/") && !aside(file))) ? "each tab" : null;
}
