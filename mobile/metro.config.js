// The app uses the site's own search, filter and data code, which lives outside this folder.
const { getDefaultConfig } = require("expo/metro-config");
const path = require("node:path");

const config = getDefaultConfig(__dirname);
const root = path.resolve(__dirname, "..");
config.watchFolders = ["shared", "web/src", "web/public/places"].map((folder) => path.join(root, folder));
// Never the site's own packages, which are in the folder above.
config.resolver.nodeModulesPaths = [path.join(__dirname, "node_modules")];
config.resolver.assetExts.push("pack");
// RevenueCat's code for browsers, a fifth of the whole bundle. On a phone it is never called.
config.resolver.resolveRequest = (context, name, platform) => (name === "@revenuecat/purchases-js-hybrid-mappings" ? { type: "empty" } : context.resolveRequest(context, name, platform));

module.exports = config;
