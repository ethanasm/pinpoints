// Tells ios.yml which simulator run a commit needs: `node tools/ship/pull.ts`. A pull request's checkout is its merge
// with main, so the commit before it is main. Anything else, such as a release, gets every flow. Needs none of the npm packages.
import { appendFileSync } from "node:fs";
import { EVERY, git, needs, NEW_LOOK, newLook, parts } from "./parts.ts";

const changed = process.env.GITHUB_EVENT_NAME === "pull_request" ? git("diff", "--name-only", "--no-renames", "HEAD^1", "HEAD") : null;
const app = parts();
const run = changed ? needs(changed, app) : "every flow";
const look = changed && newLook(changed, app) ? NEW_LOOK : [];
const matrix = [...(run === "every flow" ? EVERY : run ? [{ part: "each tab", flows: "look/look" }] : []), ...look];
console.log(run ? `This needs ${run}.` : "Nothing the app is made of changed.", look.length ? "The new look did." : "");
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `parts=${JSON.stringify(matrix)}\n`);
