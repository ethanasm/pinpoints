import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, test } from "vitest";

const root = resolve(import.meta.dirname, "../..");
const script = join(root, "scripts/ios-sim-prep.sh");
const list = join(root, "scripts/ios-slim-services.txt");

test("slim service list keeps required simulator and XCUITest daemons enabled", () => {
  const labels = readFileSync(list, "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  expect(labels.length).toBeGreaterThan(100);
  expect(new Set(labels).size).toBe(labels.length);
  for (const noisy of ["com.apple.apsd", "com.apple.PosterBoard", "com.apple.chronod"]) {
    expect(labels).toContain(noisy);
  }
  for (const required of [
    "com.apple.assistantd",
    "com.apple.gamed",
    "com.apple.sharingd",
    "com.apple.locationd",
    "com.apple.SpringBoard",
    "com.apple.backboardd",
    "com.apple.testmanagerd",
  ]) {
    expect(labels).not.toContain(required);
  }
});

test("ios-sim-prep.sh merges disabled.plist, preserves Accessibility keys, and handles cold simulators", () => {
  const dir = mkdtempSync(join(tmpdir(), "pinpoints-sim-prep-"));
  try {
    const disabledRoot = join(dir, "tmp");
    const devicesRoot = join(dir, "devices");
    const udid = "8032D466-0CD8-413E-84DF-4E303703E126";

    // Seed an existing runtime explicit-enable entry to ensure merging preserves it.
    const storeDir = join(disabledRoot, `com.apple.CoreSimulator.SimDevice.${udid}`);
    mkdirSync(storeDir, { recursive: true });
    writeFileSync(
      join(storeDir, "disabled.plist"),
      `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>com.apple.runtime.keep</key><false/></dict></plist>\n`,
    );

    // Seed an existing Accessibility plist key to ensure Reduce Motion merges rather than clobbering.
    const prefsDir = join(devicesRoot, udid, "data/Library/Preferences");
    mkdirSync(prefsDir, { recursive: true });
    const accPath = join(prefsDir, "com.apple.Accessibility.plist");
    execFileSync("python3", [
      "-c",
      "import plistlib,sys; plistlib.dump({'ExistingKey': 'keep'}, open(sys.argv[1],'wb'), fmt=plistlib.FMT_BINARY)",
      accPath,
    ]);

    execFileSync(script, [udid], {
      env: { ...process.env, SIM_DISABLED_ROOT: disabledRoot, SIM_DEVICES_ROOT: devicesRoot },
    });

    const disabledXml = readFileSync(join(storeDir, "disabled.plist"), "utf8");
    expect(disabledXml).toContain("<key>com.apple.runtime.keep</key>\n\t<false/>");
    expect(disabledXml).toContain("<key>com.apple.apsd</key>\n\t<true/>");
    expect(disabledXml).toContain("<key>com.apple.PosterBoard</key>\n\t<true/>");

    expect(existsSync(accPath)).toBe(true);
    const accJson = execFileSync("python3", [
      "-c",
      "import json,plistlib,sys; print(json.dumps(plistlib.load(open(sys.argv[1],'rb')), sort_keys=True))",
      accPath,
    ], { encoding: "utf8" }).trim();
    expect(JSON.parse(accJson)).toEqual({ ExistingKey: "keep", ReduceMotionEnabled: true });

    // Cold simulator: neither disabled.plist nor data/Library/Preferences exists yet.
    const coldUdid = "A1B2C3D4-E5F6-4789-ABCD-0123456789AB";
    execFileSync(script, [coldUdid], {
      env: { ...process.env, SIM_DISABLED_ROOT: disabledRoot, SIM_DEVICES_ROOT: devicesRoot },
    });
    const coldDisabled = join(disabledRoot, `com.apple.CoreSimulator.SimDevice.${coldUdid}`, "disabled.plist");
    expect(existsSync(coldDisabled)).toBe(true);
    expect(readFileSync(coldDisabled, "utf8")).toContain("<key>com.apple.apsd</key>\n\t<true/>");
    expect(existsSync(join(devicesRoot, coldUdid, "data/Library/Preferences/com.apple.Accessibility.plist"))).toBe(false);

    // Reject missing, empty, degenerate, or path-traversal UDIDs.
    for (const args of [[], [""], ["---"], ["../bad"], ["8032D466-0CD8-413E-84DF-4E303703E12"]]) {
      expect(() => execFileSync(script, args, {
        env: { ...process.env, SIM_DISABLED_ROOT: disabledRoot, SIM_DEVICES_ROOT: devicesRoot },
        stdio: "pipe",
      }), JSON.stringify(args)).toThrow();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
