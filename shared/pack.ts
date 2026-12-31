// One file holding many: how the iPhone app keeps and downloads its data, a file each for hotels and
// flights. tools/site/app.ts writes them and mobile/src/files.ts reads them, one part at a time,
// because all of the hotels at once is 10 MB.
//
// The first 10 bytes are the length of the header, padded with spaces. Then the header, as JSON, and
// then the files one after another.

/** Raised when the app of an older version could no longer read the file. 2: Auberge Collection, a chain that older apps can't show. 3: Wyndham, the same. 4: 1 Hotels, the same. */
export const FORMAT = 4;
const LENGTH = 10;

export interface PackHeader {
  format: number;
  version: string;
  /** When the data was built, YYYY-MM-DD. */
  built: string;
  /** Name, and how many bytes. */
  files: [name: string, bytes: number][];
}

export type Kind = "hotels" | "flights" | "trains";

/** What the app asks the site for, at /data/app.json, to learn whether there is newer data. One the site was built without is missing. */
export interface AppIndex extends Partial<Record<Kind, { version: string; built: string; path: string; md5: string }>> {
  format: number;
}

export interface Pack extends Omit<PackHeader, "files"> {
  /** Bytes in the whole file. */
  size: number;
  /** The names of the files in it. */
  names: string[];
  /** Null when there is no such file. */
  read(name: string): string | null;
}

export function writePack(version: string, built: string, files: Map<string, string>): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const parts = [...files].map(([name, body]) => [name, encoder.encode(body)] as const);
  const header = encoder.encode(JSON.stringify({ format: FORMAT, version, built, files: parts.map(([name, body]) => [name, body.length]) } satisfies PackHeader));
  const all = [encoder.encode(String(header.length).padEnd(LENGTH)), header, ...parts.map(([, body]) => body)];
  const out = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of all) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** `bytes` hands over part of the file. Throws when it isn't one this can read. */
export function openPack(bytes: (from: number, length: number) => Uint8Array): Pack {
  const decoder = new TextDecoder();
  const text = (from: number, length: number) => decoder.decode(bytes(from, length));
  const length = Number(text(0, LENGTH));
  if (!Number.isInteger(length) || length <= 0) throw new Error("Not a pack");
  const { format, version, built, files } = JSON.parse(text(LENGTH, length)) as PackHeader;
  if (format !== FORMAT) throw new Error(`Pack format ${format}`);
  let at = LENGTH + length;
  const where = new Map(files.map(([name, size]) => {
    const from = at;
    at += size;
    return [name, [from, size]] as const;
  }));
  return {
    format, version, built, size: at, names: [...where.keys()],
    read(name) {
      const spot = where.get(name);
      return spot ? text(...spot) : null;
    },
  };
}
