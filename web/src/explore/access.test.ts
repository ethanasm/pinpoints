import { afterEach, expect, test, vi } from "vitest";
import { makeAccess, type Access, type Answer } from "./access.ts";

/** A server whose answers come when the test says so, in any order. */
function world(first: Access = { pro: false, sure: "yes" }) {
  const asked: { say(answer: Answer | null): Promise<void>; fail(): Promise<void>; signal: AbortSignal }[] = [];
  const timers: { work: () => void; wait: number; off: boolean }[] = [];
  const seen = { changes: 0, others: 0 };
  const settle = () => new Promise<void>((done) => setTimeout(done));
  const access = makeAccess(first, {
    ask: (signal) => new Promise((yes, no) => asked.push({ signal, say: (a) => { yes(a); return settle(); }, fail: () => { no(new Error("offline")); return settle(); } })),
    now: () => 0,
    later: (work, wait) => { const timer = { work, wait, off: false }; timers.push(timer); return () => { timer.off = true; }; },
    changed: () => { seen.changes++; }, other: () => { seen.others++; },
  });
  return { access, asked, timers, seen };
}
const ada = (access: boolean, until: number | null = null): Answer => ({ signedIn: true, access, owner: "ada", until });
afterEach(() => { vi.restoreAllMocks(); });

test("Pro that ended, and Pro bought in another tab, are both seen when someone comes back", async () => {
  const { access, asked } = world({ pro: true, sure: "yes" });
  void access.check();
  // Nothing goes away while it is asked, and nothing is sold.
  expect(access.now()).toEqual({ pro: true, sure: "asking" });
  await asked[0]!.say(ada(false));
  expect(access.now()).toEqual({ pro: false, sure: "yes" });
  void access.check();
  await asked[1]!.say(ada(true));
  expect(access.now()).toEqual({ pro: true, sure: "yes" });
});

test("the last question counts, whichever answer comes first", async () => {
  for (const order of [[0, 1], [1, 0]]) {
    const { access, asked } = world();
    void access.check();
    void access.check();
    expect(asked[0]!.signal.aborted).toBe(true);
    for (const i of order) await asked[i]!.say(ada(i === 1));
    expect(access.now()).toEqual({ pro: true, sure: "yes" });
  }
});

test("without an answer what was known stays and nothing is sold", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  for (const pro of [true, false]) {
    const { access, asked } = world({ pro, sure: "yes" });
    void access.check();
    await asked[0]!.fail();
    expect(access.now()).toEqual({ pro, sure: "no" });
  }
});

test("another account, or none, leaves nothing of the one before", async () => {
  for (const next of [{ signedIn: true, access: true, owner: "bob" }, { signedIn: false }]) {
    const { access, asked, seen } = world();
    void access.check();
    await asked[0]!.say(ada(true));
    void access.check();
    await asked[1]!.say(next);
    expect(seen.others).toBe(1);
  }
});

test("a question without an answer leaves the timer for the end of access", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const { access, asked, timers } = world();
  void access.check();
  await asked[0]!.say(ada(true, 60));
  void access.check();
  await asked[1]!.fail();
  expect(timers.map((t) => t.off)).toEqual([false]);
  timers[0]!.work();
  await asked[2]!.say(ada(false));
  expect(access.now()).toEqual({ pro: false, sure: "yes" });
});

test("someone who signs in keeps what they had looked for", async () => {
  const { access, asked, seen } = world();
  void access.check();
  await asked[0]!.say({ signedIn: false });
  void access.check();
  await asked[1]!.say(ada(true));
  expect(seen.others).toBe(0);
  expect(access.now()).toEqual({ pro: true, sure: "yes" });
});

test("it asks again just after access ends, once, and not when that is over", async () => {
  const { access, asked, timers } = world();
  void access.check();
  await asked[0]!.say(ada(true, 60));
  expect(timers.map((t) => t.wait)).toEqual([65_000]);
  timers[0]!.work();
  await asked[1]!.say(ada(true, -1));
  expect(timers).toHaveLength(1);
  void access.check();
  await asked[2]!.say(ada(true, Number.MAX_SAFE_INTEGER));
  // Longer than a browser's timer can wait, which would go off at once.
  expect(timers[1]!.wait).toBeLessThan(2 ** 31);
  access.stop();
  expect(timers[1]!.off).toBe(true);
});

test("where there are no accounts the page is right as it came", async () => {
  const { access, asked } = world({ pro: true, sure: "yes" });
  void access.check();
  await asked[0]!.say(null);
  expect(access.now()).toEqual({ pro: true, sure: "yes" });
});
