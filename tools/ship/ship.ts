// Tells testflight.yml whether to send a build and as which version: `node tools/ship/ship.ts`, with BY_HAND=1 for a
// run somebody started. It needs git's whole history and its tags, and none of the npm packages.
import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { git, parts } from "./parts.ts";
import { last, plan } from "./plan.ts";

const released = last(git("tag", "-l", "mobile-v*"));
// Files that are gone have to count as well, and mobile/ covers its own.
const files = [...parts().filter((file) => !file.startsWith("mobile/")), "mobile", ":!mobile/e2e", ":!mobile/*.test.ts", ":!mobile/*.md"];
// Two dots leave out what the last release had already, also when this commit is older than that one.
const subjects = released ? git("log", "--format=%s", `mobile-v${released}..HEAD`, "--", ...files) : [];
const { version: written } = JSON.parse(readFileSync(join(import.meta.dirname, "../../mobile/package.json"), "utf8")) as { version: string };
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
