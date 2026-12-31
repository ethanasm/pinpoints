import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const script = join(import.meta.dirname, "../scripts/deploy-turn.sh");

/** Runs the script with a made-up `gh`: main's commits, newest first, and the ones that have had their turn. `down` fails the requests it matches. */
function turn(sha: string, main: string[], had: string[], args = ["worker", "claim"], down = "") {
  const dir = mkdtempSync(join(tmpdir(), "turn-"));
  const [out, calls] = [join(dir, "out"), join(dir, "calls")];
  writeFileSync(out, "");
  writeFileSync(calls, "");
  writeFileSync(join(dir, "gh"), `#!/usr/bin/env bash
echo "$*" >> "${calls}"
case "$*" in
  ${down ? `*${down}*) exit 1 ;;` : ""}
  *commits?sha=main*) printf '%s\\n' ${main.join(" ")} ;;
  *-X\\ POST*) echo "{}" ;;
  ${had.map((s) => `*commits/${s}/status*) echo other; echo deploy-turn-worker ;;`).join("\n  ")}
  *) ;;
esac
`);
  chmodSync(join(dir, "gh"), 0o755);
  execFileSync(script, args, { env: { PATH: `${dir}:${process.env.PATH}`, SHA: sha, GH_TOKEN: "x", GITHUB_REPOSITORY: "o/r", GITHUB_OUTPUT: out }, stdio: "pipe" });
  return { deploy: readFileSync(out, "utf8").trim(), claimed: readFileSync(calls, "utf8").includes(`statuses/${sha}`) };
}

describe("whose turn it is to be published", () => {
  it("publishes a commit while newer ones are still being checked", () => {
    expect(turn("b", ["d", "c", "b", "a"], ["a"])).toEqual({ deploy: "deploy=true", claimed: true });
  });
  it("never publishes over a newer one", () => {
    expect(turn("b", ["d", "c", "b", "a"], ["c"])).toEqual({ deploy: "deploy=false", claimed: false });
  });
  it("publishes the same commit again", () => {
    expect(turn("b", ["b", "a"], ["b", "a"]).deploy).toBe("deploy=true");
  });
  it("keeps the two sites apart", () => {
    expect(turn("b", ["c", "b"], ["c"], ["pages", "claim"]).deploy).toBe("deploy=true");
  });
  it("only answers when it isn't asked to claim", () => {
    expect(turn("b", ["c", "b"], [], ["worker"])).toEqual({ deploy: "deploy=true", claimed: false });
  });
  it.each(["commits?sha", "/status?", "statuses/"])("publishes nothing when GitHub doesn't answer %s", (down) => {
    expect(() => turn("b", ["c", "b"], [], ["worker", "claim"], down)).toThrow();
  });
  it("leaves out a commit that isn't on main", () => {
    expect(turn("x", ["b", "a"], [])).toEqual({ deploy: "deploy=false", claimed: false });
  });
});
