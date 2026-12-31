// The hotels of the world as lights on a start screen's globe, with their file fetched once.
import type { Overlay } from "../stage/stage.ts";

declare const __DATA__: string;

let lit: Promise<Overlay> | undefined;
const fetched = async () => {
  const [response, { overlay }] = await Promise.all([fetch(`${__DATA__}/lights.json`), import("../lights.ts")]);
  if (!response.ok) throw new Error(`${response.status} for lights`);
  return overlay((await response.json()) as number[]);
};
export const lights = () => (lit ??= fetched().catch((error: unknown) => { lit = undefined; throw error; }));
