import { afterEach, expect, test, vi } from "vitest";
import { makeAccess, type Access, type Answer } from "./access.ts";

/** In seconds, as the server says it. */
const NOW = 1_800_000_000;

/** A server whose answers come when the test says so, in any order. */
function world(first: Access = { pro: false, sure: "yes" }) {
  const asked: { say(answer: Answer | null): Promise<void>; fail(): Promise<void>; signal: AbortSignal }[] = [];
  const timers: { work: () => void; wait: number; due: number; off: boolean; rang: boolean }[] = [];
  const seen = { changes: 0, others: 0 };
  const settle = () => new Promise<void>((done) => setTimeout(done));
  let clock = NOW * 1000;
  /** Moves the clock there and rings what is due by then, in order. `late` leaves the timers asleep. */
  const at = async (seconds: number, late = false) => {
    clock = seconds * 1000;
    for (let due; !late && (due = timers.find((t) => !t.off && !t.rang && t.due <= clock)); ) { due.rang = true; due.work(); }
    await settle();
  };
  const access = makeAccess(first, {
    ask: (signal) => new Promise((yes, no) => asked.push({ signal, say: (a) => { yes(a); return settle(); }, fail: () => { no(new Error("offline")); return settle(); } })),
    now: () => clock,
    later: (work, wait) => { const timer = { work, wait, due: clock + wait, off: false, rang: false }; timers.push(timer); return () => { timer.off = true; }; },
    changed: () => { seen.changes++; }, other: () => { seen.others++; },
  });
  return { access, asked, timers, seen, at };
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

test("someone who signs in keeps what they had looked for", async () => {
  const { access, asked, seen } = world();
  void access.check();
  await asked[0]!.say({ signedIn: false });
  void access.check();
  await asked[1]!.say(ada(true));
  expect(seen.others).toBe(0);
  expect(access.now()).toEqual({ pro: true, sure: "yes" });
});

const T = NOW + 100;
const yes = { pro: true, sure: "yes" }, no = { pro: false, sure: "no" }, asking = { pro: false, sure: "asking" };
/** What the server says of someone with access of their own, bundled access, or both. */
const has = (until: number | null, bundledUntil?: unknown): Answer => ({ ...ada(true, until), bundledUntil });
const quiet = () => vi.spyOn(console, "warn").mockImplementation(() => {});

test("Pro ends to the second with the last of what gives it, when nobody answers too", async () => {
  quiet();
  const cases: [name: string, answer: Answer, end: number][] = [
    ["their own", has(T), T], ["bundled alone", has(null, T), T], ["the same end in both", has(T, T), T],
    ["their own after bundled", has(T + 30, T), T + 30], ["bundled after their own", has(T - 30, T), T],
    ["bundled removed", has(T + 30, null), T + 30], ["bundled that is no time", has(T, "soon"), T], ["bundled in milliseconds", has(T, T * 1000), T],
  ];
  for (const [name, answer, end] of cases) for (const how of ["fails", "never comes", "late timer"]) {
    const { access, asked, at } = world({ pro: false, sure: "yes" });
    void access.check();
    await asked[0]!.say(answer);
    await at(end - 1);
    expect([access.now(), asked.length], name).toEqual([yes, 1]);
    await at(end, how === "late timer");
    if (how === "late timer") { expect(access.now(), name).toEqual(no); continue; }
    expect([access.now(), asked.length], name).toEqual([asking, 2]);
    if (how === "fails") await asked[1]!.fail();
    await at(end + 4);
    expect([access.now(), asked.length], name).toEqual([how === "fails" ? no : asking, 2]);
    await at(end + 5);
    // A failure is tried once more, and no more than that.
    if (how === "fails") await asked[2]!.fail();
    await at(end + 90);
    expect([access.now(), asked.length], name).toEqual(how === "fails" ? [no, 3] : [asking, 2]);
  }
});

test("a bundled end that makes no sense opens nothing by itself", async () => {
  for (const bad of [0, -1, 1.5, "soon", T * 1000, {}]) {
    const { access, asked } = world();
    void access.check();
    await asked[0]!.say(has(null, bad));
    expect(access.now(), String(bad)).toEqual(no);
  }
});

test("a question that failed earlier doesn't keep Pro past its end", async () => {
  quiet();
  const { access, asked, at } = world();
  void access.check();
  await asked[0]!.say(has(T));
  await at(T - 2);
  void access.check();
  await asked[1]!.fail();
  expect(access.now()).toEqual({ pro: true, sure: "no" });
  await at(T);
  await asked[2]!.say(ada(false));
  expect(access.now()).toEqual({ pro: false, sure: "yes" });
});

test("an answer on its way while Pro ends isn't given up, and an old one is asked about once more", async () => {
  const { access, asked, at } = world();
  void access.check();
  await asked[0]!.say(has(null, T));
  await at(T - 2);
  void access.check();
  await at(T);
  expect([access.now(), asked.length, asked[1]!.signal.aborted]).toEqual([asking, 2, false]);
  await asked[1]!.say(has(null, T));
  expect(access.now()).toEqual(no);
  await at(T + 4);
  expect(asked).toHaveLength(2);
  await at(T + 5);
  // Still the old end. This one was asked after it, so it isn't asked again and again.
  await asked[2]!.say(has(null, T));
  await at(T + 90);
  expect([access.now(), asked.length]).toEqual([no, 3]);
});

test("a renewal opens it again at once, or keeps it open until the new end", async () => {
  const { access, asked, at, timers } = world();
  void access.check();
  await asked[0]!.say(has(T));
  await at(T);
  await asked[1]!.say(has(null, T + 30));
  expect(access.now()).toEqual(yes);
  void access.check();
  await asked[2]!.say(has(null, T + 60));
  await at(T + 30);
  expect([access.now(), asked.length]).toEqual([yes, 3]);
  await at(T + 60);
  expect([access.now(), asked.length]).toEqual([asking, 4]);
  access.stop();
  expect(timers.filter((t) => !t.off && !t.rang)).toEqual([]);
});

test("Pro without an end is believed for a day, and one far away is never asked about early", async () => {
  quiet();
  const { access, asked, at, timers } = world({ pro: true, sure: "yes" });
  void access.check();
  await asked[0]!.fail();
  await at(NOW + 86_399);
  expect(access.now()).toEqual({ pro: true, sure: "no" });
  await at(NOW + 86_400);
  expect(access.now()).toEqual(asking);
  await asked[1]!.say(ada(true, Number.MAX_SAFE_INTEGER));
  // Longer than a browser's timer can wait, which would go off at once.
  expect(Math.max(...timers.map((t) => t.wait))).toBeLessThan(2 ** 31);
  await at(NOW + 90 * 86_400);
  expect([access.now(), asked.length]).toEqual([yes, 2]);
});

test("no accounts any more, after there were some, is no answer", async () => {
  quiet();
  for (const pro of [true, false]) for (const end of [T, T + 30]) {
    const { access, asked, at } = world({ pro, sure: "yes" });
    void access.check();
    await asked[0]!.say(has(end, T));
    await at(T - 1);
    void access.check();
    await asked[1]!.say(null);
    expect(access.now()).toEqual({ pro: true, sure: "no" });
    await at(end - 1);
    expect(access.now()).toEqual({ pro: true, sure: "no" });
    await at(end);
    await asked[2]!.say(null);
    expect(access.now()).toEqual(no);
    await at(end + 5);
    await asked[3]!.say(null);
    await at(end + 90);
    expect([access.now(), asked.length]).toEqual([no, 4]);
  }
  // Someone without Pro isn't sold anything either, and someone signed out is an answer too.
  for (const answer of [ada(false), { signedIn: false }]) {
    const { access, asked } = world({ pro: true, sure: "yes" });
    void access.check();
    await asked[0]!.say(answer);
    void access.check();
    await asked[1]!.say(null);
    expect(access.now()).toEqual(no);
  }
});

test("where nobody asks, as on a site without accounts, Pro has no end", async () => {
  const { access, at, timers } = world({ pro: true, sure: "yes" });
  await at(NOW + 90 * 86_400);
  expect(access.now()).toEqual({ pro: true, sure: "yes" });
  expect(timers).toEqual([]);
});

test("where there are no accounts the page is right as it came", async () => {
  const { access, asked, at } = world({ pro: true, sure: "yes" });
  void access.check();
  await asked[0]!.say(null);
  await at(NOW + 90 * 86_400);
  expect(access.now()).toEqual({ pro: true, sure: "yes" });
});
