// Whether main has something new for the iPhone app, and which version it becomes. For testflight.yml.

/** What a commit's subject asks for. Before 1.0 a breaking change raises the middle number too, so 1.0.0 is only ever set by hand. */
export function next(version: string, subjects: string[]): string {
  const [major, minor, patch] = parts(version);
  if (subjects.some((s) => /^[a-z]+(\([^)]*\))?!:/.test(s)) && major > 0) return `${major + 1}.0.0`;
  if (subjects.some((s) => /^(feat(\([^)]*\))?|[a-z]+(\([^)]*\))?!):/.test(s))) return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

function parts(version: string): [number, number, number] {
  const found = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!found) throw new Error(`${version} isn't a version like 1.2.3`);
  return [Number(found[1]), Number(found[2]), Number(found[3])];
}

export function newer(a: string, b: string): boolean {
  const [x, y] = [parts(a), parts(b)];
  const at = x.findIndex((n, i) => n !== y[i]);
  return at >= 0 && x[at]! > y[at]!;
}

/** The highest version among the tags, whatever order they come in. */
export const last = (tags: string[]): string | null =>
  tags.flatMap((tag) => /^mobile-v(\d+\.\d+\.\d+)$/.exec(tag)?.[1] ?? []).reduce<string | null>((best, v) => (best && !newer(v, best) ? best : v), null);

/**
 * `written` is the version in mobile/package.json. It counts when it is higher than the last release,
 * which is how somebody sets one by hand. With nothing new, only a run started by hand sends a build,
 * and it keeps its version: TestFlight tells builds apart by their number.
 */
export function plan({ written, released, subjects, byHand }: { written: string; released: string | null; subjects: string[]; byHand: boolean }): { version: string } | null {
  if (!released) return { version: written };
  if (!subjects.length) return byHand ? { version: released } : null;
  return { version: newer(written, released) ? written : next(released, subjects) };
}

const IMPORT = /(?:^|[\s;])(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?["'](\.[^"']+)["']|(?:import|require)\(\s*["'](\.[^"']+)["']\s*\)/g;

/** The files a file loads, as they are written. Types are left out, as they don't reach the app. */
export const imports = (code: string): string[] => [...code.matchAll(IMPORT)].map((m) => (m[1] ?? m[2])!);

/** Files of mobile/ that never reach a phone. */
export const aside = (file: string): boolean => /^mobile\/e2e\/|\.test\.ts$|\.md$/.test(file);
