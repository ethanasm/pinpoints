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
// The new look, off until the maintainer has seen it: with PINPOINTS_NEXT=1 a file X.next.ts takes the place of X.ts beside it,
// as on the site (tools/site/next.ts). The new file may build on the one it replaces.
const NEXT = process.env.PINPOINTS_NEXT === "1";
config.resolver.resolveRequest = (context, name, platform) => {
  if (name === WEB_STORE) return { type: "empty" };
  const found = context.resolveRequest(context, name, platform);
  if (!NEXT || found.type !== "sourceFile" || !/^\..*\.tsx?$/.test(name)) return found;
  const other = found.filePath.replace(/(\.\w+)$/, ".next$1");
  return other !== context.originModulePath && fs.existsSync(other) ? { ...found, filePath: other } : found;
};

module.exports = config;
