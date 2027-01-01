// Keeps a text on the phone so that a crash or a full phone half way through can't lose it. Pure, so it can be tested without one.

export interface Slot {
  /** The text, or null when there is none. Throws when there may be one that can't be read. */
  read(): string | null;
  write(text: string): void;
  /** Puts this file in the place of the other one. */
  replace(other: Slot): void;
}

type Parse<T> = (text: string) => T | null;

/**
 * The main file is only ever swapped for a whole one, never written to. Throws, with everything as it was, when a file
 * can't be read: that is no sign that there is nothing in it.
 */
export function writeWhole(main: Slot, spare: Slot, text: string, parse: Parse<unknown>): void {
  const whole = (slot: Slot) => { const kept = slot.read(); return kept !== null && parse(kept) !== null; };
  // A swap that was cut short is finished first, as the spare is then the only whole one. A spare that was cut short itself never is.
  if (!whole(main) && whole(spare)) spare.replace(main);
  spare.write(text);
  spare.replace(main);
}

/**
 * What was kept, or null for nothing. Throws when a file can't be read, because then nobody knows.
 * The spare counts only when the swap was cut short, after the old one went and before the new one came.
 */
export function readWhole<T>(main: Slot, spare: Slot, parse: Parse<T>): T | null {
  for (const slot of [main, spare]) {
    const text = slot.read();
    const value = text === null ? null : parse(text);
    if (value !== null) return value;
  }
  return null;
}
