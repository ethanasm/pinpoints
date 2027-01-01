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
export interface Answer { signedIn: boolean; owner?: string; access?: boolean; /** When access ends, in seconds. */ until?: number | null }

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

/** A little after the end, so that the server has passed it too. */
const AFTER = 5_000;
/** The longest a timer can wait in a browser. */
const LONGEST = 2 ** 31 - 1;

export function makeAccess(first: Access, world: World) {
  let state = first;
  /** Who is signed in. Someone who wasn't and now is stays the same person, with what they had looked for. */
  let owner: string | undefined;
  let asking: AbortController | undefined;
  let callOff = () => {};
  const become = (next: Access) => {
    if (next.pro === state.pro && next.sure === state.sure) return;
    state = next;
    world.changed();
  };
  async function check(): Promise<void> {
    // Only the last one asked counts, whichever answer is first.
    asking?.abort();
    const own = (asking = new AbortController());
    become({ ...state, sure: "asking" });
    try {
      const answer = await world.ask(own.signal);
      if (asking !== own) return;
      // Until there is an answer the timer stays, as access still ends when it was to.
      callOff();
      if (!answer) return become(first);
      if (owner !== undefined && answer.owner !== owner) return world.other();
      owner = answer.owner;
      const pro = answer.signedIn && answer.access === true;
      const wait = (answer.until ?? 0) * 1000 - world.now();
      if (pro && wait > 0) callOff = world.later(() => void check(), Math.min(LONGEST, wait + AFTER));
      become({ pro, sure: "yes" });
    } catch (error) {
      if (asking !== own) return;
      console.warn(error);
      // What was last known stays, as for someone who is back without a connection.
      become({ ...state, sure: "no" });
    }
  }
  return { now: () => state, check, stop: () => { asking?.abort(); asking = undefined; callOff(); if (state.sure === "asking") state = { ...state, sure: "no" }; } };
}
