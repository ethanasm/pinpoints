// The parts of Intl that the site's code uses and Hermes, React Native's JavaScript engine, doesn't have.
import COUNTRIES from "./countries.json";

/** Country names, and nothing else that the real one can name. */
export class DisplayNames {
  of(code: string): string {
    return (COUNTRIES as Record<string, string>)[code] ?? code;
  }
}

/** "A, B, and C" or "A, B, or C", as in American English. */
export class ListFormat {
  private readonly word: string;
  constructor(_locale?: string, { type }: { type?: string } = {}) {
    this.word = type === "disjunction" ? "or" : "and";
  }
  format(items: Iterable<string>): string {
    const all = [...items];
    return all.length < 3 ? all.join(` ${this.word} `) : `${all.slice(0, -1).join(", ")}, ${this.word} ${all.at(-1)}`;
  }
}

const intl = Intl as unknown as Record<string, unknown>;
intl["DisplayNames"] ??= DisplayNames;
intl["ListFormat"] ??= ListFormat;
