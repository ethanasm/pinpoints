// Reads one day of adsb.lol's archive: a tar of about 4 GB with one file per aircraft, published
// in parts as GitHub release files. It is read as it arrives and never stored.

const DAY = 86_400_000;
const PART_WAIT = 60_000;

export const addDays = (day: string, n: number): string => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);

/** Where a day may be, likeliest first. A day near New Year can be in either year's repository. */
export function places(day: string): string[] {
  const year = Number(day.slice(0, 4));
  const near = day.slice(5) >= "12-25" ? [year, year + 1] : day.slice(5) <= "01-07" ? [year, year - 1] : [year];
  return near.flatMap((y) => ["prod", "staging"].map((kind) => {
    const tag = `v${day.replaceAll("-", ".")}-planes-readsb-${kind}-0`;
    return `https://github.com/adsblol/globe_history_${y}/releases/download/${tag}/${tag}.tar`;
  }));
}

export interface Part {
  url: string;
  size: number;
}

/** The bytes of a published file, or nothing if there is no such file. */
async function sizeOf(url: string): Promise<number | undefined> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(30_000) });
      if (response.status === 404) return undefined;
      const size = Number(response.headers.get("content-length"));
      if (response.ok && size) return size;
      throw new Error(`${response.status} from ${url}`);
    } catch (error) {
      if (attempt >= 5) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2 ** attempt * 1000));
    }
  }
}

/** The day's parts, from whichever of the archive's two servers caught more. Empty if there is none. */
export async function findDay(day: string, size: (url: string) => Promise<number | undefined> = sizeOf): Promise<Part[]> {
  let best: Part[] = [];
  const total = (parts: Part[]) => parts.reduce((sum, p) => sum + p.size, 0);
  for (const base of places(day)) {
    const parts: Part[] = [];
    // Large days are split into .aa, .ab and so on. A small one can be whole.
    const whole = await size(base);
    if (whole) parts.push({ url: base, size: whole });
    else {
      for (let i = 0; i < 26; i++) {
        const url = `${base}.a${String.fromCharCode(97 + i)}`;
        const bytes = await size(url);
        if (!bytes) break;
        parts.push({ url, size: bytes });
      }
    }
    if (total(parts) > total(best)) best = parts;
  }
  return best;
}

/** The parts as one stream. A dropped connection picks up where it stopped. */
export async function* download(parts: Part[]): AsyncGenerator<Uint8Array> {
  for (const { url, size } of parts) {
    let at = 0;
    for (let failures = 0; at < size;) {
      const stop = new AbortController();
      let timer = setTimeout(() => stop.abort(), PART_WAIT);
      try {
        const response = await fetch(url, { headers: at ? { range: `bytes=${at}-` } : {}, signal: stop.signal });
        if (!response.ok || !response.body || (at && response.status !== 206)) throw new Error(`${response.status} from ${url}`);
        for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
          clearTimeout(timer);
          at += chunk.length;
          failures = 0;
          yield chunk;
          timer = setTimeout(() => stop.abort(), PART_WAIT);
        }
        if (at < size) throw new Error(`${url} stopped at ${at} of ${size} bytes`);
      } catch (error) {
        if (++failures > 6) throw error;
        await new Promise((resolve) => setTimeout(resolve, 2 ** failures * 1000));
      } finally {
        clearTimeout(timer);
      }
    }
    if (at !== size) throw new Error(`${url} sent ${at} bytes, not ${size}`);
  }
}

const BLOCK = 512;
const text = (bytes: Uint8Array, from: number, length: number) => {
  const end = bytes.indexOf(0, from);
  return new TextDecoder().decode(bytes.subarray(from, end < 0 || end > from + length ? from + length : end));
};

/** The files in a tar whose names pass. Throws unless the tar ends properly, so a cut-off one is noticed. */
export async function* untar(chunks: AsyncIterable<Uint8Array>, wanted: (name: string) => boolean): AsyncGenerator<{ name: string; data: Uint8Array<ArrayBuffer> }> {
  const source = chunks[Symbol.asyncIterator]();
  let chunk: Uint8Array = new Uint8Array(0);
  let at = 0;
  /** Reads exactly `into.length` bytes, or skips `skip` of them. */
  async function take(count: number, into?: Uint8Array): Promise<void> {
    for (let done = 0; done < count;) {
      if (at === chunk.length) {
        const next = await source.next();
        if (next.done) throw new Error("The archive stops part way through");
        [chunk, at] = [next.value, 0];
        continue;
      }
      const n = Math.min(count - done, chunk.length - at);
      into?.set(chunk.subarray(at, at + n), done);
      at += n;
      done += n;
    }
  }
  const header = new Uint8Array(BLOCK);
  let long = "";
  for (;;) {
    await take(BLOCK, header);
    if (header.every((b) => b === 0)) break;
    // Sizes are octal text, or binary once past 8 GB, which none of these are.
    const size = parseInt(text(header, 124, 12).trim(), 8);
    if (!Number.isFinite(size)) throw new Error("The archive has a broken header");
    const kind = String.fromCharCode(header[156]!);
    const name = long || text(header, 0, 100);
    const padding = (BLOCK - (size % BLOCK)) % BLOCK;
    if (kind === "L") {
      const buffer = new Uint8Array(size);
      await take(size, buffer);
      long = text(buffer, 0, size);
    } else {
      long = "";
      if ((kind === "0" || kind === "\0") && wanted(name)) {
        const data = new Uint8Array(size);
        await take(size, data);
        yield { name, data };
      } else await take(size);
    }
    await take(padding);
  }
  // What follows the end marker is padding. Read it, so that the byte count is checked too.
  while (!(await source.next()).done);
}
