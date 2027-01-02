// The app uses the site's own search, filter and data code, which lives outside this folder.
const { getDefaultConfig } = require("expo/metro-config");
const fs = require("node:fs");
const path = require("node:path");

const config = getDefaultConfig(__dirname);
const root = path.resolve(__dirname, "..");
config.watchFolders = ["shared", "web/src"].map((folder) => path.join(root, folder));
// Never the site's own packages, which are in the folder above.
config.resolver.nodeModulesPaths = [path.join(__dirname, "node_modules")];
config.resolver.assetExts.push("pack");
// RevenueCat's code for browsers, a fifth of the whole bundle. On a phone it is never called.
const WEB_STORE = "@revenuecat/purchases-js-hybrid-mappings";
// The new look, which testflight.yml builds since the maintainer said so on 2027-01-02: with PINPOINTS_NEXT=1 a file X.next.ts takes the place of X.ts beside it,
// as on the site (tools/site/next.ts). One that builds on the file it replaces asks for it as `././X.ts`: Metro remembers what a
// name means for everyone in a folder, so it can't go by who asks, and the new file would get itself.
const NEXT = process.env.PINPOINTS_NEXT === "1";
config.resolver.resolveRequest = (context, name, platform) => {
  if (name === WEB_STORE) return { type: "empty" };
  const found = context.resolveRequest(context, name, platform);
  if (!NEXT || found.type !== "sourceFile" || !/^\..*\.tsx?$/.test(name)) return found;
  if (name.startsWith("././")) return found;
  const other = found.filePath.replace(/(\.\w+)$/, ".next$1");
  return fs.existsSync(other) ? { ...found, filePath: other } : found;
};

module.exports = config;
