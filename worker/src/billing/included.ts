// Pro that comes with a Vacation Price Tracker plan. That app's server says who has one and until when, and this keeps
// its last answer. It is off until INCLUDED_PRO is on and both secrets are set, which the maintainer decides.
//
// Neither side ever sends an address: both make the same keyed hash of one that Google or Apple vouched for.
// Times are in seconds, and the ones in an answer are by their clock.
import { accountsConfig } from "../accounts/config.ts";
import { hexHmac, sha256 } from "../accounts/crypto.ts";
import type { Database } from "../accounts/d1.ts";
import { bearer, json, readText, reason } from "../accounts/http.ts";
import type { Log } from "../axiom.ts";
import { type BillingEnv, type IncludedConfig, includedConfig } from "./config.ts";

const PATH = "/internal/v1/vpt-entitlement-revoked";
const MAX_BODY = 1_024;
/** A page waits for the answer. */
const TIMEOUT_MS = 3_000;
const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** How far their clock may be from ours. */
const CLOCK = 5 * MINUTE;

interface Row {
  email_hash: string;
  until: number;
  checked_at: number;
  next_check_at: number;
}
interface Answer {
  /** 0 when they have none. */
  until: number;
  renewing: boolean;
  checkedAt: number;
}

const isTime = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0 && (value as number) < 1e11;

/** What their server answered, or an error when any of it makes no sense: half an answer must not open or close anything. */
function read(body: unknown, now: number): Answer {
  const { active, access_until: until, in_renewal_buffer: renewing, checked_at: checkedAt } = Object(body) as Record<string, unknown>;
  if (typeof active !== "boolean" || typeof renewing !== "boolean" || !isTime(checkedAt) || Math.abs(checkedAt - now) > CLOCK || (active ? !isTime(until) : until !== null)) {
    throw new Error("Vacation Price Tracker's answer makes no sense");
  }
  return { until: active ? (until as number) : 0, renewing: active && renewing, checkedAt };
}

/** When to ask again: within the day, where this access ends, and about a renewal that is on its way at every hourly run. */
const nextCheck = (a: Answer, now: number) => {
  // One that just ended by our clock may not have by theirs, and be about to renew.
  if (a.until <= now) return now + (a.until > now - DAY ? MINUTE : HOUR);
  return Math.min(a.until, now + (a.renewing ? HOUR / 2 : DAY));
};

export class Included {
  constructor(
    private readonly db: Database,
    private readonly config: IncludedConfig,
    /** The addresses that Google or Apple vouched for when this person last signed in. */
    private readonly emails: (userId: string) => Promise<string[]>,
    private readonly deps: { fetch: typeof fetch; log: Log },
  ) {}

  /**
   * Until when someone has it, or null. With `ask` it asks again about what is due. When their server doesn't
   * answer, what it last said holds until its own end, and not a second longer.
   */
  async until(userId: string, now: number, ask: boolean): Promise<number | null> {
    const hashes = await Promise.all((await this.emails(userId)).map((email) => hexHmac(this.config.secret, email.trim().toLowerCase())));
    let rows = await this.rows(userId);
    // An address that is no longer theirs gives them nothing.
    for (const { email_hash } of rows.filter((r) => !hashes.includes(r.email_hash))) {
      await this.db.prepare("DELETE FROM included_access WHERE user_id = ? AND email_hash = ?").bind(userId, email_hash).run();
    }
    if (ask && this.config.asks) {
      const due = [...new Set(hashes)].filter((hash) => (rows.find((r) => r.email_hash === hash)?.next_check_at ?? 0) <= now);
      await Promise.all(due.map((hash) => this.check(userId, hash, now)));
      if (due.length) rows = await this.rows(userId);
    }
    const until = Math.max(0, ...rows.filter((r) => hashes.includes(r.email_hash)).map((r) => r.until));
    return until > now ? until : null;
  }

  /** Has the next look ask again, as after signing in. */
  async askSoon(userId: string): Promise<void> {
    await this.db.prepare("UPDATE included_access SET next_check_at = 0 WHERE user_id = ?").bind(userId).run();
  }

  /** Who has it and should be asked about without waiting for a visit. Renewals on their way come first. */
  async due(now: number, limit: number): Promise<string[]> {
    if (!this.config.asks) return [];
    const { results } = await this.db.prepare(
      // `until > 0` is for the index.
      "SELECT user_id FROM included_access WHERE until > 0 AND until > ?1 AND next_check_at <= ?1 GROUP BY user_id ORDER BY MAX(renewing) DESC, MIN(next_check_at) LIMIT ?2",
    ).bind(now, limit).all<{ user_id: string }>();
    return results.map((r) => r.user_id);
  }

  /**
   * Access ended early, or ends sooner than they said, at `end`: of two plans the longer one went. It never makes it longer.
   * An answer that they gave later than that already knows, and stays. Everyone it was for is asked about again.
   */
  async revoke(hash: string, at: number, end: number | null): Promise<void> {
    await this.db.batch([
      this.db.prepare("UPDATE included_access SET until = MIN(until, ?), renewing = 0 WHERE email_hash = ? AND checked_at <= ?").bind(end ?? 0, hash, at),
      this.db.prepare("UPDATE included_access SET revoked_at = MAX(revoked_at, ?), next_check_at = 0 WHERE email_hash = ?").bind(at, hash),
    ]);
  }

  private async rows(userId: string): Promise<Row[]> {
    return (await this.db.prepare("SELECT email_hash, until, checked_at, next_check_at FROM included_access WHERE user_id = ?").bind(userId).all<Row>()).results;
  }

  private async check(userId: string, hash: string, now: number): Promise<void> {
    try {
      // Before asking, so that news of an early end has somewhere to go while the answer is on its way.
      await this.db.prepare("INSERT OR IGNORE INTO included_access (user_id, email_hash) VALUES (?, ?)").bind(userId, hash).run();
      const answer = await this.ask(hash, now);
      if (answer) return await this.save(userId, hash, answer, now);
      // Switched off over there. What was given stays until its end.
      await this.later(userId, hash, now, HOUR);
    } catch (err) {
      this.deps.log(JSON.stringify({ event: "included_check_failed", error: reason(err) }));
      await this.later(userId, hash, now, MINUTE).catch(() => {});
    }
  }

  /** Null when it is switched off there. */
  private async ask(hash: string, now: number): Promise<Answer | null> {
    const res = await this.deps.fetch(`${this.config.server}/v1/internal/entitlement`, {
      method: "POST",
      headers: { authorization: `Bearer ${this.config.token}`, "content-type": "application/json" },
      body: JSON.stringify({ email_hash: hash }),
      // Nobody else gets the token.
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Vacation Price Tracker: HTTP ${res.status}`);
    return read(await res.json(), now);
  }

  /** Never over a later answer, and nothing opens again with one from before an early end. Of two from the same second, the one that ends sooner counts. An answer refused here leaves them to be asked about at the next look. */
  private async save(userId: string, hash: string, a: Answer, now: number): Promise<void> {
    await this.db.prepare(
      `UPDATE included_access SET until = ?3, renewing = ?4, checked_at = ?5, next_check_at = ?6
       WHERE user_id = ?1 AND email_hash = ?2 AND checked_at <= ?5 AND (?3 = 0 OR ((checked_at < ?5 OR ?3 < until) AND revoked_at < ?5))`,
    ).bind(userId, hash, a.until, a.renewing ? 1 : 0, a.checkedAt, nextCheck(a, now)).run();
  }

  /**
   * Asks again after a failure. Never later than where their access ends, as it may have been renewed, and every minute
   * in the day after it: nobody should stay without it for longer than the other server is away.
   */
  private async later(userId: string, hash: string, now: number, wait: number): Promise<void> {
    await this.db.prepare(
      `UPDATE included_access SET next_check_at = CASE WHEN until > ?3 THEN MIN(until, ?3 + ?4) WHEN until > ?3 - ${DAY} THEN ?3 + ${MINUTE} ELSE ?3 + ?4 END
       WHERE user_id = ?1 AND email_hash = ?2`,
    ).bind(userId, hash, now, wait).run();
  }
}

/**
 * Vacation Price Tracker says that someone's access ended early: a payment failed for good, was given back, or the account is gone.
 * Where another plan of theirs still gives it, `access_until` says until when.
 * It works while asking is switched off too. Null, as if it didn't exist, until the secrets are set.
 */
export async function handleIncluded(request: Request, env: BillingEnv, deps: { now: () => number; log: Log; fetch: typeof fetch }): Promise<Response | null> {
  if (new URL(request.url).pathname !== PATH) return null;
  try {
    const accounts = accountsConfig(env);
    const config = accounts && includedConfig(env);
    if (!config || request.method !== "POST") return null;
    // Hashes, so that the time it takes says nothing about the token.
    if ((await sha256(bearer(request) ?? "")) !== (await sha256(config.token))) return json({ error: "not from Vacation Price Tracker" }, 401);
    const text = await readText(request, MAX_BODY);
    let body: Record<string, unknown> = {};
    try {
      body = Object(JSON.parse(text ?? "")) as Record<string, unknown>;
    } catch { /* Refused below. */ }
    const { email_hash: hash, revoked_at: at, access_until: end = null } = body;
    // One from the future would keep out every answer until then.
    if (typeof hash !== "string" || !/^[0-9a-f]{64}$/.test(hash) || !isTime(at) || at > deps.now() + CLOCK || (end !== null && !isTime(end))) return json({ error: "bad request" }, 400);
    await new Included(accounts.db, config, async () => [], deps).revoke(hash, at, end);
    return json({ received: true });
  } catch (err) {
    // They send it again.
    deps.log(JSON.stringify({ event: "included_revoke_failed", error: reason(err) }));
    return json({ error: "unavailable" }, 503);
  }
}
