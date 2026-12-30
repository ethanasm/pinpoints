// Turns one day of the flight archive into a small file of flights: `node tools/flights/day.ts
// 2026-12-20 out/`. Writes nothing, and says so, if the archive has no such day or a cut-off one.
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { gzipSync } from "node:zlib";
import { download, findDay, untar } from "./archive.ts";

const BATCH = 8 << 20;

/** Fewer aircraft than this and most of the day is missing. A normal day has about 60,000. */
const FEWEST_AIRCRAFT = 25_000;

export async function readDay(day: string, folder: string): Promise<boolean> {
  const started = Date.now();
  const parts = await findDay(day);
  if (!parts.length) {
    console.log(`::warning::The archive has nothing for ${day}`);
    return false;
  }
  const lines: string[] = [];
  let aircraft = 0;
  let bad = 0;
  const count = Math.max(1, Math.min(8, availableParallelism()));
  const idle: Worker[] = [];
  let wake = () => {};
  let failed: unknown;
  const workers = Array.from({ length: count }, () => {
    const worker = new Worker(new URL("./legs.worker.ts", import.meta.url));
    worker.on("message", (answer: { lines: string[]; bad: number }) => {
      for (const line of answer.lines) lines.push(line);
      bad += answer.bad;
      idle.push(worker);
      wake();
    });
    worker.on("error", (error) => { failed = error; wake(); });
    idle.push(worker);
    return worker;
  });
  const free = async (many: number) => {
    while (idle.length < many && !failed) await new Promise<void>((resolve) => { wake = resolve; });
    if (failed) throw failed;
  };
  let batch: Uint8Array<ArrayBuffer>[] = [];
  let bytes = 0;
  const send = async () => {
    await free(1);
    idle.pop()!.postMessage(batch, batch.map((b) => b.buffer));
    [batch, bytes] = [[], 0];
  };
  try {
    for await (const { data } of untar(download(parts), (name) => name.includes("/trace_full_"))) {
      aircraft++;
      batch.push(data);
      bytes += data.length;
      if (bytes > BATCH) await send();
    }
    if (batch.length) await send();
    await free(count);
  } finally {
    await Promise.all(workers.map((worker) => worker.terminate()));
  }
  const gb = parts.reduce((sum, p) => sum + p.size, 0) / 1e9;
  console.log(`${day}: ${gb.toFixed(1)} GB, ${aircraft} aircraft, ${lines.length} flights, ${bad} unreadable, ${Math.round((Date.now() - started) / 1000)} s`);
  if (aircraft < FEWEST_AIRCRAFT) {
    console.log(`::warning::${day} is mostly missing from the archive, so it doesn't count`);
    return false;
  }
  mkdirSync(folder, { recursive: true });
  const path = join(folder, `${day}.csv.gz`);
  writeFileSync(`${path}.part`, gzipSync(lines.sort().join("\n")));
  renameSync(`${path}.part`, path);
  return true;
}

if (import.meta.main) {
  const [day, folder] = process.argv.slice(2);
  if (!day || !/^\d{4}-\d\d-\d\d$/.test(day) || !folder) throw new Error("Usage: node tools/flights/day.ts 2026-12-20 folder");
  try {
    await readDay(day, folder);
  } catch (error) {
    // A day that can't be read counts as missing. The build decides whether enough are left.
    console.log(`::warning::${day} couldn't be read: ${String(error)}`);
  }
}
