import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axiomRow, createLog } from "../src/axiom.ts";

const env = { AXIOM_TOKEN: "xaat-test-secret", AXIOM_DATASET: "logs" };
const line = (event: string, rest = {}) => JSON.stringify({ event, ...rest });

describe("Axiom logs", () => {
  let out: string[];
  let sent: { url: string; init: RequestInit }[];
  let waiting: Promise<unknown>[];
  let answer: () => Promise<Response>;
  const log = (e = env as Parameters<typeof createLog>[0]) =>
    createLog(e, {
      fetch: (url, init) => {
        sent.push({ url, init });
        return answer();
      },
      waitUntil: (p) => void waiting.push(p),
    });
  const rows = () => sent.map((s) => JSON.parse(String(s.init.body))[0]);

  beforeEach(() => {
    out = [];
    sent = [];
    waiting = [];
    answer = async () => new Response("{}");
    vi.spyOn(console, "log").mockImplementation((l) => void out.push(l));
    vi.spyOn(console, "error").mockImplementation((l) => void out.push(l));
  });
  afterEach(() => vi.restoreAllMocks());

  it("uses the other apps' columns and puts everything else in one map field", () => {
    expect(axiomRow(line("feed_error", { feed: "bart", status: 403, remaining: null }), new Date(0))).toEqual({
      _time: "1970-01-01T00:00:00.000Z",
      app: "pinpoints",
      service: "pinpoints",
      env: "production",
      level: "error",
      event: "feed_error",
      msg: "feed_error",
      status: 403,
      fields: { feed: "bart", remaining: null },
    });
  });

  it("puts the cause where the dashboard's error tables look", () => {
    expect(axiomRow(line("refresh_failed", { feed: "bart", error: "TypeError" }), new Date())).toMatchObject({
      err: { message: "TypeError" },
      fields: { feed: "bart" },
    });
  });

  it("says which site a line is from", () => {
    log({ ...env, BILLING_MODE: "test" })(line("users.stats"));
    log({ ...env, BILLING_MODE: "live" })(line("users.stats"));
    expect(rows().map((r) => r.env)).toEqual(["test", "production"]);
  });

  it("marks failures as errors and the rest as info", () => {
    const level = (event: string) => axiomRow(line(event), new Date()).level;
    expect(["page_failed", "hourly_failed", "email_failed", "email_misconfigured"].map(level)).toEqual(["error", "error", "error", "error"]);
    expect(["billing_failed", "accounts_misconfigured", "duplicate_subscription", "unknown_product"].map(level)).toEqual(["error", "error", "error", "error"]);
    expect(level("emails_waiting")).toBe("warn");
    expect(["users.stats", "feed_ok", "feed_slow"].map(level)).toEqual(["info", "info", "info"]);
  });

  it("sends a line to the dataset and still prints it", async () => {
    log()(line("feed_ok", { feed: "muniTrips" }));
    await Promise.all(waiting);
    expect(sent[0]?.url).toBe("https://api.axiom.co/v1/datasets/logs/ingest");
    expect(new Headers(sent[0]?.init.headers).get("authorization")).toBe("Bearer xaat-test-secret");
    expect(rows()[0].fields).toEqual({ feed: "muniTrips" });
    expect(out).toEqual([line("feed_ok", { feed: "muniTrips" })]);
  });

  it("sends a sign-in but never prints it, with or without a token", async () => {
    const signIn = line("auth.signin", { provider: "google", platform: "web", free: false });
    log()(signIn);
    log({ AXIOM_DATASET: "logs" })(signIn);
    await Promise.all(waiting);
    expect(rows()).toHaveLength(1);
    expect(rows()[0].event).toBe("auth.signin");
    expect(out).toEqual([]);
  });

  it("only prints when there is no token", () => {
    log({ AXIOM_DATASET: "logs" })(line("feed_ok"));
    expect(sent).toEqual([]);
    expect(out).toHaveLength(1);
  });

  it("survives Axiom refusing or not answering, and never prints the token", async () => {
    answer = async () => new Response("no", { status: 403 });
    log()(line("feed_ok"));
    await Promise.all(waiting);
    answer = async () => { throw new TypeError("failed with xaat-test-secret"); };
    log()(line("feed_ok"));
    await Promise.all(waiting);
    expect(out.filter((l) => l.includes("axiom_send_failed"))).toEqual([
      line("axiom_send_failed", { status: 403 }),
      line("axiom_send_failed", { error: "TypeError" }),
    ]);
    expect(out.join()).not.toContain("xaat");
  });

  it("does not throw on a line that is not JSON", () => {
    expect(() => log()("nonsense")).not.toThrow();
  });
});
