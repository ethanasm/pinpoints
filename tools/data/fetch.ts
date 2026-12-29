// Downloads with retries, and a cache in .cache/ (not committed) so a rerun is quick.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const CACHE = join(import.meta.dirname, "../../.cache");

export async function getText(url: string, tries = 4): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(180_000) });
      if (response.ok) return await response.text();
      if (response.status < 500 && response.status !== 429) throw Object.assign(new Error(`${response.status} from ${url}`), { final: true });
      throw new Error(`${response.status} from ${url}`);
    } catch (error) {
      if ((error as { final?: boolean }).final || attempt >= tries) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2 ** attempt * 1000));
    }
  }
}

export async function cached(name: string, url: string): Promise<string> {
  const path = join(CACHE, name);
  if (existsSync(path)) return readFileSync(path, "utf8");
  const body = await getText(url);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.part`, body);
  renameSync(`${path}.part`, path);
  return body;
}
