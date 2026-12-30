// One of the threads that `day.ts` shares the aircraft between.
import { parentPort } from "node:worker_threads";
import { legsOf, toLine } from "./legs.ts";

parentPort!.on("message", (files: Uint8Array[]) => {
  let bad = 0;
  const lines = files.flatMap((file) => {
    try {
      return legsOf(file).map(toLine);
    } catch {
      bad++;
      return [];
    }
  });
  parentPort!.postMessage({ lines, bad });
});
