// Which days an account was used, and the hourly numbers made from that. No event here holds an
// email, a name or an id.
import type { Database } from "./accounts/d1.ts";
import { reason } from "./accounts/http.ts";
import type { Log } from "./axiom.ts";

const DAY = 86_400;
/** The longest count is 30 days, today included. */
const KEPT_DAYS = 31;

/** Never throws: nobody is kept out because a visit couldn't be counted. */
export async function noteActivity(db: Database, userId: string, now: number, log: Log): Promise<void> {
  try {
    await db.prepare("INSERT OR IGNORE INTO user_activity_days (user_id, day) VALUES (?, ?)").bind(userId, Math.floor(now / DAY)).run();
  } catch (err) {
    log(JSON.stringify({ event: "activity_failed", error: reason(err) }));
  }
}

/** Days are UTC days with today included, as in the owner's other apps. */
export async function logUsage(db: Database, log: Log, now: number): Promise<void> {
  const today = Math.floor(now / DAY);
  await db.prepare("DELETE FROM user_activity_days WHERE day <= ?").bind(today - KEPT_DAYS).run();
  const running = (trial: 0 | 1) => `(SELECT COUNT(DISTINCT user_id) FROM subscriptions WHERE sandbox = 0 AND is_trial = ${trial} AND MAX(expires_at, COALESCE(grace_until, 0)) > ?2)`;
  const stats = await db.prepare(
    `SELECT (SELECT COUNT(*) FROM users) AS total,
     (SELECT COUNT(*) FROM users WHERE created_at >= ?1 * ${DAY}) AS new_1d,
     (SELECT COUNT(*) FROM users WHERE created_at >= (?1 - 6) * ${DAY}) AS new_7d,
     (SELECT COUNT(DISTINCT user_id) FROM user_activity_days WHERE day = ?1) AS active_1d,
     (SELECT COUNT(DISTINCT user_id) FROM user_activity_days WHERE day > ?1 - 7) AS active_7d,
     (SELECT COUNT(DISTINCT user_id) FROM user_activity_days WHERE day > ?1 - 30) AS active_30d,
     ${running(1)} AS trialing, ${running(0)} AS paying`,
  ).bind(today, now).first<Record<string, number>>();
  log(JSON.stringify({ event: "users.stats", ...stats }));
}
