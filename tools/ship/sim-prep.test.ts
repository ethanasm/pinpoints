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

test("ios-sim-prep.sh merges disabled.plist, sets Reduce Motion, and rejects invalid UDIDs", () => {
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

    const prefsDir = join(devicesRoot, udid, "data/Library/Preferences");
    mkdirSync(prefsDir, { recursive: true });

    execFileSync(script, [udid], {
      env: { ...process.env, SIM_DISABLED_ROOT: disabledRoot, SIM_DEVICES_ROOT: devicesRoot },
    });

    const disabledXml = readFileSync(join(storeDir, "disabled.plist"), "utf8");
    expect(disabledXml).toContain("<key>com.apple.runtime.keep</key>\n\t<false/>");
    expect(disabledXml).toContain("<key>com.apple.apsd</key>\n\t<true/>");
    expect(disabledXml).toContain("<key>com.apple.PosterBoard</key>\n\t<true/>");

    const accPath = join(prefsDir, "com.apple.Accessibility.plist");
    expect(existsSync(accPath)).toBe(true);
    const reduced = execFileSync("python3", ["-c", "import plistlib,sys; print(plistlib.load(open(sys.argv[1],'rb'))['ReduceMotionEnabled'])", accPath], { encoding: "utf8" }).trim();
    expect(reduced).toBe("True");

    // Reject path-traversal or malformed UDIDs.
    expect(() => execFileSync(script, ["../bad"], {
      env: { ...process.env, SIM_DISABLED_ROOT: disabledRoot, SIM_DEVICES_ROOT: devicesRoot },
      stdio: "pipe",
    })).toThrow();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
