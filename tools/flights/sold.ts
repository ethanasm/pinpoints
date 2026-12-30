// Which airline a flight is sold as. SkyWest and Republic fly for several US airlines at once, so
// theirs are told apart flight by flight, with the government's on-time records. Pure, apart from
// reading that file.
import { createInflateRaw } from "node:zlib";

/** Regional airlines that fly for others in the US: callsign code to the code in the records. */
export const REGIONAL: Record<string, string> = { SKW: "OO", RPA: "YX", ENY: "MQ", EDV: "9E", JIA: "OH", PDT: "PT", GJS: "G7", ASH: "YV", UCA: "C5", QXE: "QX" };
const MAJOR: Record<string, string> = { UA: "UAL", DL: "DAL", AA: "AAL", AS: "ASA", HA: "ASA" };
const OPERATORS = new Set(Object.values(REGIONAL));
/** A clue counts once nearly every flight that shares it was sold by one airline. */
const SURE = 0.95;

export interface Sale {
  operator: string;
  major: string;
  number: number;
  tail: string;
  from: string;
  to: string;
}

const pair = (a: string, b: string) => (a < b ? `${a}-${b}` : `${b}-${a}`);
/** What can give a flight away, best clue first. */
const clues = (s: Omit<Sale, "major">) => [
  ...(s.number ? [`n${s.operator}${s.number}`, `b${s.operator}${Math.floor(s.number / 50)}`] : []),
  ...(s.tail ? [`t${s.operator}${s.tail}`] : []),
  `r${s.operator}${pair(s.from, s.to)}`,
];

export class Sales {
  private counts = new Map<string, Record<string, number>>();
  size = 0;

  add(sale: Sale): void {
    this.size++;
    for (const clue of clues(sale)) {
      const count = this.counts.get(clue) ?? {};
      count[sale.major] = (count[sale.major] ?? 0) + 1;
      this.counts.set(clue, count);
    }
  }

  /** The major airline's callsign code, or nothing when no clue is sure. */
  majorOf(callsign: string, tail: string, from: string, to: string): string | undefined {
    const operator = REGIONAL[callsign.slice(0, 3)];
    if (!operator) return undefined;
    const number = Number(/^[A-Z]{3}(\d{1,4})$/.exec(callsign)?.[1] ?? 0);
    for (const clue of clues({ operator, number, tail, from, to })) {
      const count = this.counts.get(clue);
      if (!count) continue;
      const [[major, most]] = Object.entries(count).sort((a, b) => b[1] - a[1]) as [[string, number]];
      if (most / Object.values(count).reduce((a, b) => a + b, 0) >= SURE) return MAJOR[major];
    }
    return undefined;
  }
}

/** The fields of a line of CSV whose quoted fields can hold commas. */
export function fields(line: string): string[] {
  const out: string[] = [];
  for (const m of line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)) out.push(m[1]?.replaceAll('""', '"') ?? m[2] ?? "");
  return out;
}

/** The lines of the first CSV in a zip. */
export async function* zippedLines(zip: Buffer): AsyncGenerator<string> {
  let at = zip.lastIndexOf(Buffer.from("PK\x05\x06", "latin1"));
  if (at < 0) throw new Error("Not a whole zip file");
  at = zip.readUInt32LE(at + 16);
  while (zip.readUInt32LE(at) === 0x02014b50) {
    const [size, name, extra, comment, start] = [zip.readUInt32LE(at + 20), zip.readUInt16LE(at + 28), zip.readUInt16LE(at + 30), zip.readUInt16LE(at + 32), zip.readUInt32LE(at + 42)];
    if (zip.toString("latin1", at + 46, at + 46 + name).endsWith(".csv")) {
      const from = start + 30 + zip.readUInt16LE(start + 26) + zip.readUInt16LE(start + 28);
      const inflate = createInflateRaw();
      inflate.end(zip.subarray(from, from + size));
      let rest = "";
      for await (const chunk of inflate as AsyncIterable<Buffer>) {
        const lines = (rest + chunk.toString("latin1")).split("\n");
        rest = lines.pop()!;
        yield* lines;
      }
      if (rest) yield rest;
      return;
    }
    at += 46 + name + extra + comment;
  }
  throw new Error("No CSV in the zip file");
}

export interface SaleRecord extends Sale {
  date: string;
  cancelled: boolean;
}

export async function* readRecords(zip: Buffer): AsyncGenerator<SaleRecord> {
  let at: number[] | undefined;
  for await (const line of zippedLines(zip)) {
    const f = fields(line);
    if (!at) {
      const names = f.map((n) => n.trim());
      at = ["FlightDate", "IATA_Code_Marketing_Airline", "IATA_Code_Operating_Airline", "Flight_Number_Operating_Airline", "Tail_Number", "Origin", "Dest", "Cancelled"].map((n) => names.indexOf(n));
      if (at.includes(-1)) throw new Error("The on-time records have changed their columns");
      continue;
    }
    const [date, major, operator, number, tail, from, to, cancelled] = at.map((i) => f[i] ?? "") as [string, string, string, string, string, string, string, string];
    if (date) yield { date, major, operator, number: Number(number), tail, from, to, cancelled: cancelled.startsWith("1") };
  }
}

export async function learnSales(zip: Buffer): Promise<Sales> {
  const sales = new Sales();
  for await (const record of readRecords(zip)) if (OPERATORS.has(record.operator) && record.operator !== record.major) sales.add(record);
  if (sales.size < 50_000) throw new Error(`Only ${sales.size} regional flights in the on-time records`);
  return sales;
}
