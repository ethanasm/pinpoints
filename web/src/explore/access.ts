// Whether someone has Pro, kept right while a page stays open: it can end, begin in another tab, or the account can change.
// The server marks the page it sends, and this asks again when someone comes back to it. Never for a filter or a move of the map.
// What it is told is used here and kept nowhere.

export interface Access {
  /** Whether to show all of what needs Pro. */
  pro: boolean;
  /** Whether that is known just now. Nothing is sold to someone who may have it. */
  sure: "yes" | "asking" | "no";
}
/** What the server says of an account, as far as it matters here. */
export interface Answer { signedIn: boolean; owner?: string; access?: boolean;
  /** When access ends, in seconds. Far away for someone who never pays. */
  until?: number | null;
  /** When access that comes with Vacation Price Tracker ends, in seconds. Our server sends it only while INCLUDED_PRO is on. */
  bundledUntil?: unknown;
}

export interface World {
  /** Null where there are no accounts at all, and it throws when there is no answer. */
  ask(signal: AbortSignal): Promise<Answer | null>;
  /** In milliseconds. */
  now(): number;
  /** Calls back after that long. What it returns calls it off. */
  later(work: () => void, wait: number): () => void;
  changed(): void;
  /** Another person is signed in than before, or nobody: nothing of the one before may stay. */
  other(): void;
}

/** Around the end an answer may be from before a renewal, or not come. It is asked once more this much later. */
const AFTER = 5_000;
/** How long Pro is believed when nobody said when it ends, as in the app. */
const DAY = 86_400_000;
/** The longest a timer can wait in a browser. */
const LONGEST = 2 ** 31 - 1;

/**
 * When what was answered ends, in milliseconds: the last of what gives access. To the second, as both times already have
 * what is allowed for a late renewal. A bundled one that isn't a time in seconds opens nothing, as in the app.
 */
function endOf({ until, bundledUntil }: Answer, now: number): number {
  const none = bundledUntil === undefined || bundledUntil === null;
  if (none && typeof until !== "number") return now + DAY;
  const bundled = Number.isSafeInteger(bundledUntil) && (bundledUntil as number) < 1e11 ? (bundledUntil as number) : 0;
  return Math.max(until ?? 0, bundled) * 1000;
}

export function makeAccess(first: Access, world: World) {
  let state = first;
  /** When Pro ends by what was last said, whether or not anyone answers then. Never where nobody asks, as without accounts. */
  let end = Infinity;
  let begun = false;
  /** Something was said about the account, so there are accounts here. */
  let answered = false;
  /** Who is signed in. Someone who wasn't and now is stays the same person, with what they had looked for. */
  let owner: string | undefined;
  let asking: AbortController | undefined;
  let callOff = () => {};
  const become = (next: Access) => {
    if (next.pro === state.pro && next.sure === state.sure) return;
    state = next;
    world.changed();
  };
  const still = () => state.pro && world.now() < end;
  function wait(): void {
    callOff();
    callOff = state.pro && end < Infinity ? world.later(ring, Math.min(LONGEST, Math.max(0, Math.ceil(end - world.now())))) : () => {};
  }
  function ring(): void {
    if (still()) return wait();
    // Pro is over now. Someone who renewed has it back with the answer, and until then nothing is sold.
    if (asking) become({ pro: false, sure: "asking" });
    else void check();
  }
  /** Asks once more after a question from around the end that didn't settle it. That one is later, so it is the last. */
  function again(asked: number): void {
    if (world.now() < end || asked >= end + AFTER) return;
    callOff();
    callOff = world.later(() => void check(), AFTER);
  }
  async function check(): Promise<void> {
    // Only the last one asked counts, whichever answer is first.
    asking?.abort();
    const own = (asking = new AbortController());
    const asked = world.now();
    // The page said that there is Pro, and not for how long.
    if (!begun) end = asked + DAY;
    begun = true;
    become({ pro: still(), sure: "asking" });
    wait();
    try {
      const answer = await world.ask(own.signal);
      if (asking !== own) return;
      // No accounts any more is a fault of the server, and says nothing of what someone has.
      if (!answer && answered) throw new Error("No accounts, where there were some");
      asking = undefined;
      if (!answer) {
        end = Infinity;
        become(first);
        return wait();
      }
      answered = true;
      if (owner !== undefined && answer.owner !== owner) return world.other();
      owner = answer.owner;
      const open = answer.signedIn && answer.access === true;
      const now = world.now();
      end = open ? endOf(answer, now) : 0;
      // Access that is over by its own time opens nothing, however late the answer came. Nothing is sold on it either.
      become({ pro: open && now < end, sure: open && now >= end ? "no" : "yes" });
      wait();
      if (open) again(asked);
    } catch (error) {
      if (asking !== own) return;
      asking = undefined;
      console.warn(error);
      // What was last known stays until its end, as for someone who is back without a connection.
      become({ pro: still(), sure: "no" });
      again(asked);
    }
  }
  return {
    /** A timer can be late, as after the device slept, and Pro is over all the same. */
    now: (): Access => (state.pro && !still() ? { pro: false, sure: state.sure === "asking" ? "asking" : "no" } : state),
    check,
    stop: () => { asking?.abort(); asking = undefined; callOff(); if (state.sure === "asking") state = { ...state, sure: "no" }; },
  };
}
