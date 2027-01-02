// Downloads one file of the data. A connection that goes silent is given up, so that "Try again" comes instead of waiting for good.

/** As long as something still arrives, however slowly, it goes on. */
export const SILENCE = 20_000;

export async function getJson(url: string): Promise<unknown> {
  const limit = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const heard = () => { clearTimeout(timer); timer = setTimeout(() => limit.abort(new Error(`Nothing more came of ${url}`)), SILENCE); };
  heard();
  try {
    const response = await fetch(url, { signal: limit.signal });
    if (!response.ok) throw new Error(`${response.status} for ${url}`);
    if (!response.body) return await response.json();
    return await new Response(response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform(part, on) { heard(); on.enqueue(part); } }))).json();
  } finally {
    clearTimeout(timer);
  }
}
