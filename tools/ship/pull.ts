// Tells ios.yml which simulator run a commit needs: `node tools/ship/pull.ts`. A pull request's checkout is its merge
// with main, so the commit before it is main. Anything else, such as a release, gets every flow. Needs none of the npm packages.
import { appendFileSync } from "node:fs";
import { EVERY, git, needs, parts } from "./parts.ts";

const run = process.env.GITHUB_EVENT_NAME === "pull_request" ? needs(git("diff", "--name-only", "--no-renames", "HEAD^1", "HEAD"), parts()) : "every flow";
const matrix = run === "every flow" ? EVERY : run ? [{ part: "each tab", flows: "look/look" }] : [];
console.log(run ? `This needs ${run}.` : "Nothing the app is made of changed.");
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `parts=${JSON.stringify(matrix)}\n`);
