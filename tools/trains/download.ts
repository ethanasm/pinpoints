// Downloads a timetable to disk, with retries. Uses nothing but Node, so the job that holds the logins needs no packages.
import { createWriteStream, existsSync, mkdirSync, openSync, readSync, closeSync, renameSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

/** A copy this fresh is used again, for running the build by hand more than once. */
const FRESH = 12 * 3_600_000;

export async function download(url: string, path: string, headers: Record<string, string> = {}, tries = 4): Promise<void> {
  if (existsSync(path) && Date.now() - statSync(path).mtimeMs < FRESH) return;
  mkdirSync(dirname(path), { recursive: true });
  // Never the query or the headers, which can hold a login.
  const shown = url.split("?")[0];
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(900_000) });
      if (!response.ok || !response.body) throw Object.assign(new Error(`${response.status} from ${shown}`), { final: response.status < 500 && response.status !== 429 });
      await pipeline(Readable.fromWeb(response.body as import("node:stream/web").ReadableStream), createWriteStream(`${path}.part`));
      const start = Buffer.alloc(2);
      const file = openSync(`${path}.part`, "r");
      readSync(file, start);
      closeSync(file);
      // A page saying sorry comes with a 200 too.
      if (start.toString("latin1") !== "PK" && start.toString("hex") !== "1f8b") throw new Error(`Not an archive from ${shown}`);
      renameSync(`${path}.part`, path);
      return;
    } catch (error) {
      if ((error as { final?: boolean }).final || attempt >= tries) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2 ** attempt * 2000));
    }
  }
}
