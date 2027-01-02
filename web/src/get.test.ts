import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getJson, SILENCE } from "./get.ts";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

/** A server whose answer comes as it is told. */
function server() {
  let body!: ReadableStreamDefaultController<Uint8Array>;
  let answer!: () => void;
  vi.stubGlobal("fetch", (_url: string, { signal }: { signal: AbortSignal }) => new Promise<Response>((done, fail) => {
    const stream = new ReadableStream<Uint8Array>({ start(to) { body = to; } });
    signal.addEventListener("abort", () => { fail(signal.reason as Error); try { body.error(signal.reason); } catch { /* It had ended. */ } });
    answer = () => done(new Response(stream));
  }));
  return { answer: () => answer(), send: (text: string) => body.enqueue(new TextEncoder().encode(text)), end: () => body.close() };
}

test("a slow answer is waited for as long as it goes on", async () => {
  const from = server();
  const got = getJson("/data/a.json");
  await vi.advanceTimersByTimeAsync(SILENCE - 1);
  from.answer();
  for (const part of ['{"a"', ":[1,", "2]}"]) { from.send(part); await vi.advanceTimersByTimeAsync(SILENCE - 1); }
  from.end();
  expect(await got).toEqual({ a: [1, 2] });
  expect(vi.getTimerCount()).toBe(0);
});

test("one that waits for its turn behind another goes on, and is given up once both are silent", async () => {
  const first = server();
  const slow = getJson("/data/a.json");
  const second = server();
  let over = false;
  const waiting = getJson("/data/b.json").catch((error: Error) => { over = true; return error.message; });
  first.answer();
  for (const part of ["[1", ",2", "]"]) { await vi.advanceTimersByTimeAsync(SILENCE - 1); first.send(part); }
  first.end();
  expect(await slow).toEqual([1, 2]);
  await vi.advanceTimersByTimeAsync(SILENCE - 1);
  expect(over).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(await waiting).toBe("Nothing more came of /data/b.json");
  void second;
});

test("one that never comes, or stops halfway, is given up", async () => {
  for (const half of [false, true]) {
    const from = server();
    const got = expect(getJson("/data/a.json")).rejects.toThrow("Nothing more came of /data/a.json");
    if (half) { from.answer(); await vi.advanceTimersByTimeAsync(0); from.send('{"a"'); await vi.advanceTimersByTimeAsync(0); }
    await vi.advanceTimersByTimeAsync(SILENCE);
    await got;
  }
});

test("an answer that isn't the file is a failure", async () => {
  vi.stubGlobal("fetch", async () => new Response("no", { status: 404 }));
  await expect(getJson("/data/a.json")).rejects.toThrow("404 for /data/a.json");
});
