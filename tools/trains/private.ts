// Downloads the two timetables that need a login: Great Britain's and New South Wales's. It runs in a
// job of its own with no packages installed, so that nothing else ever sees the logins.
//
//   private.ts [folder]
import { join } from "node:path";
import { download } from "./download.ts";
import { FEEDS, secret } from "./feeds.ts";

const folder = process.argv[2] ?? join(import.meta.dirname, "../../.cache/trains");
let failed = 0;
const get = async (name: string, start: () => Promise<void>) => {
  try {
    await start();
    console.log(`${name}: downloaded`);
  } catch (error) {
    // The build keeps the last good file for a country that is missing.
    failed++;
    console.log(`::error::${name}: ${(error as Error).message}`);
  }
};

const nsw = FEEDS.find((f) => f.id === "nsw")!;
await get("New South Wales", () => download(nsw.url as string, join(folder, "nsw.zip"), nsw.headers!()));
await get("Great Britain", () => {
  const login = Buffer.from(`${secret("NETWORK_RAIL_USERNAME")}:${secret("NETWORK_RAIL_PASSWORD")}`).toString("base64");
  // It answers with a redirect to a storage server, and fetch doesn't send the login on to another host.
  return download("https://publicdatafeeds.networkrail.co.uk/ntrod/CifFileAuthenticate?type=CIF_ALL_FULL_DAILY&day=toc-full", join(folder, "gb.json.gz"), { authorization: `Basic ${login}` });
});
if (failed === 2) process.exit(1);
