// Keeps a text on the phone so that a crash or a full phone half way through can't lose it. Pure, so it can be tested without one.

export interface Slot {
  /** The text, or null when there is none. */
  read(): string | null;
  write(text: string): void;
  /** Puts this file in the place of the other one. */
  replace(other: Slot): void;
}

/** The main file is only ever swapped for a whole one, never written to. */
export function writeWhole(main: Slot, spare: Slot, text: string): void {
  // A swap that was cut short is finished first, as the spare is then the only whole one.
  if (main.read() === null && spare.read() !== null) spare.replace(main);
  spare.write(text);
  spare.replace(main);
}

/** The spare counts only when the swap was cut short, after the old one went and before the new one came. */
export function readWhole<T>(main: Slot, spare: Slot, parse: (text: string) => T | null): T | null {
  for (const slot of [main, spare]) {
    try {
      const text = slot.read();
      const value = text === null ? null : parse(text);
      if (value !== null) return value;
    } catch (error) {
      console.warn(error);
    }
  }
  return null;
}
