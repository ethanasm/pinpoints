// Sends the Worker's log lines to Axiom, in the shape the other apps use. They share one dataset, and
// `app` says whose line it is. Lines still go to the console, except those in QUIET, and Cloudflare
// keeps them for seven days. Without AXIOM_TOKEN (local dev, tests) the console is the only place.

export interface AxiomEnv {
  /** Can only write logs. A Worker secret, set with `wrangler secret put`. */
  AXIOM_TOKEN?: string;
  AXIOM_DATASET?: string;
  BILLING_MODE?: string;
}

export type Log = (line: string) => void;

interface LogDeps {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  /** Keeps the Worker alive until the line is sent, without holding up the answer. */
  waitUntil: (sent: Promise<unknown>) => void;
}

const SEND_TIMEOUT_MS = 5_000;
/** Someone paid twice, paid for something we don't know, bought where we don't sell, or never got a refund or an email that the law asks for. */
const ERRORS = new Set(["duplicate_subscription", "unknown_product", "sold_elsewhere", "email_abandoned", "refund_abandoned"]);

type Level = "info" | "warn" | "error";

function levelOf(event: string): Level {
  if (event === "emails_waiting") return "warn";
  return ERRORS.has(event) || /_(error|failed|misconfigured)$/.test(event) ? "error" : "info";
}

/** Common fields are columns. The rest go in one map field, because Axiom limits a dataset's columns. */
export function axiomRow(line: string, now: Date, test = false): Record<string, unknown> {
  const entry = JSON.parse(line) as Record<string, unknown> & { event: string };
  const { event, status, duration_ms, error, ...fields } = entry;
  return {
    _time: now.toISOString(),
    app: "pinpoints",
    service: "pinpoints",
    env: test ? "test" : "production",
    level: levelOf(event),
    event,
    msg: event,
    ...(status === undefined ? {} : { status }),
    ...(duration_ms === undefined ? {} : { duration_ms }),
    ...(error === undefined ? {} : { err: { message: error } }),
    ...(Object.keys(fields).length ? { fields } : {}),
  };
}

/** What only Axiom gets: Cloudflare keeps the request next to a line, which could say whose sign-in it was. */
const QUIET = new Set<unknown>(["auth.signin"]);

/** Takes one line of JSON with an `event`. It never throws, so logging can't break an answer. */
export function createLog(env: AxiomEnv, deps: LogDeps): Log {
  const { AXIOM_TOKEN: token, AXIOM_DATASET: dataset } = env;
  return (line) => {
    try {
      const row = axiomRow(line, new Date(), env.BILLING_MODE === "test");
      if (!QUIET.has(row.event)) (row.level === "error" ? console.error : console.log)(line);
      if (!token || !dataset) return;
      deps.waitUntil(send(deps.fetch, token, dataset, row));
    } catch (err) {
      console.error(JSON.stringify({ event: "log_failed", error: err instanceof Error ? err.name : "unknown" }));
    }
  };
}

async function send(fetch: LogDeps["fetch"], token: string, dataset: string, row: unknown): Promise<void> {
  try {
    const res = await fetch(`https://api.axiom.co/v1/datasets/${encodeURIComponent(dataset)}/ingest`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify([row]),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    await res.body?.cancel();
    if (!res.ok) console.error(JSON.stringify({ event: "axiom_send_failed", status: res.status }));
  } catch (err) {
    console.error(JSON.stringify({ event: "axiom_send_failed", error: err instanceof Error ? err.name : "unknown" }));
  }
}
