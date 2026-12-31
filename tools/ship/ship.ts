// Tells testflight.yml whether to send a build and as which version: `node tools/ship/ship.ts`, with BY_HAND=1 for a
// run somebody started. It needs git's whole history and its tags, and none of the npm packages.
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { aside, imports, last, plan } from "./plan.ts";

const root = join(import.meta.dirname, "../..");
const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 }).split("\n").filter(Boolean);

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

if (import.meta.main) {
  const released = last(git("tag", "-l", "mobile-v*"));
  // Files that are gone have to count as well, and mobile/ covers its own.
  const files = [...parts().filter((file) => !file.startsWith("mobile/")), "mobile", ":!mobile/e2e", ":!mobile/**/*.test.ts", ":!mobile/**/*.md"];
  // Two dots leave out what the last release had already, also when this commit is older than that one.
  const subjects = released ? git("log", "--format=%s", `mobile-v${released}..HEAD`, "--", ...files) : [];
  const { version: written } = JSON.parse(readFileSync(join(root, "mobile/package.json"), "utf8")) as { version: string };
  const made = plan({ written, released, subjects, byHand: process.env.BY_HAND === "1" });
  const lines = [
    released ? `The last release is ${released}. Changes to the app since:` : "Nothing has been released yet.",
    ...(released ? (subjects.length ? subjects : ["none"]).map((s) => `- ${s}`) : []),
    "",
    made ? `This build is **${made.version}**.` : "So no build is sent.",
  ];
  console.log(lines.join("\n"));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join("\n")}\n`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `version=${made?.version ?? ""}\n`);
}
