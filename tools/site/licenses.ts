// The license texts of the code and fonts inside the iPhone app, which has to carry them. `npm run licenses`
// in mobile/ writes them after bundling the app, and `npm run bundle` checks that none is missing.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

/** Everything under the same text goes together. */
export interface License { names: string[]; text: string }

/** Packages that come without the text, and whose text is the same as this one's. */
const SAME: [RegExp, string][] = [
  [/^@react-native\/|^metro-runtime$/, "react-native"],
  [/^expo-router$/, "expo"],
  [/^@revenuecat\//, "react-native-purchases"],
];

/** The folder of each package that code in the bundle came from, by its source map. */
export function packagesIn(sources: string[]): Map<string, string> {
  const found = new Map<string, string>();
  for (const source of sources) {
    // The map's paths start at mobile/, or at the repository when node_modules is a link.
    const path = /(?:^|\/)(node_modules\/.+)/.exec(source)?.[1];
    const inside = path && /^.*node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(path);
    if (inside) found.set(inside[1]!, inside[0]);
  }
  return found;
}

export function together(texts: [name: string, text: string][]): License[] {
  const by = new Map<string, Set<string>>();
  for (const [name, text] of texts) {
    // Only the line ends and the blank space around it, never a word.
    const clean = text.replace(/\r\n?/g, "\n").trim();
    by.set(clean, (by.get(clean) ?? new Set()).add(name));
  }
  const sorted = [...by].map(([text, names]) => ({ names: [...names].sort((a, b) => a.localeCompare(b, "en")), text }));
  return sorted.sort((a, b) => a.names[0]!.localeCompare(b.names[0]!, "en"));
}

if (import.meta.main) {
  const mobile = join(import.meta.dirname, "../../mobile");
  const out = join(mobile, "assets/licenses.json");
  const js = join(mobile, "dist/_expo/static/js/ios");
  const maps = readdirSync(js).filter((name) => name.endsWith(".map"));
  if (!maps.length) throw new Error("No source map in mobile/dist. Run this through npm run licenses");
  const packages = packagesIn(maps.flatMap((name) => (JSON.parse(readFileSync(join(js, name), "utf8")) as { sources: string[] }).sources));
  // A map with other paths would look like an app without packages.
  if (!packages.has("react")) throw new Error("React isn't in the source map, so its paths have changed. See packagesIn");
  // Not in the bundle, but their Swift and C++ is in the app.
  const { dependencies } = JSON.parse(readFileSync(join(mobile, "package.json"), "utf8")) as { dependencies: Record<string, string> };
  const all = Object.keys(dependencies).map((name): [string, string] => [name, `node_modules/${name}`]);
  for (const [name, folder] of all) if (readdirSync(join(mobile, folder)).some((file) => file === "ios" || file.endsWith(".podspec"))) packages.set(name, folder);

  const read = (path: string) => readFileSync(join(mobile, path), "utf8");
  const texts = readdirSync(join(mobile, "licenses")).map((file): [string, string] => [basename(file, ".txt"), read(`licenses/${file}`)]);
  for (const [name, folder] of all) if (existsSync(join(mobile, folder, "LICENSE_FONT"))) texts.push([`${name.split("/")[1]} (font)`, read(`${folder}/LICENSE_FONT`)]);
  for (const [name, folder] of packages) {
    if (existsSync(join(mobile, "licenses", `${name}.txt`))) continue;
    const from = SAME.find(([which]) => which.test(name))?.[1];
    const home = from ? `node_modules/${from}` : folder;
    const files = readdirSync(join(mobile, home)).filter((file) => /^(licen[sc]e|copying|notice)/i.test(file) && file !== "LICENSE_FONT");
    if (!files.length) throw new Error(`${name} comes without its license text. Add it as mobile/licenses/${name}.txt`);
    for (const file of files) texts.push([name, read(`${home}/${file}`)]);
  }
  const made = `${JSON.stringify(together(texts), null, 1)}\n`;
  if (process.argv.includes("--check")) {
    if (!existsSync(out) || readFileSync(out, "utf8") !== made) throw new Error("The app's license texts are out of date. Run npm run licenses in mobile/ and commit mobile/assets/licenses.json");
    console.log("The app's license texts are complete");
  } else {
    writeFileSync(out, made);
    console.log("Wrote mobile/assets/licenses.json");
  }
}
