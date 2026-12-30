// Paying, as the screens see it. Null while this build doesn't ask for it.
import { useSyncExternalStore } from "react";
import { demo } from "./demo.ts";
import { keep } from "./keep.ts";
import { makeLogin } from "./login.ts";
import { makePay, type Pay, type PayState } from "./pay.ts";
import { makeServer } from "./server.ts";
import { revenueCat } from "./shop.ts";
import { PAY } from "./switch.ts";

const now = () => Date.now() / 1000;
const wait = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms); });

export const pay: Pay | null = PAY && makePay({
  now, wait,
  ...(PAY.mode === "demo" ? demo() : { shop: revenueCat(PAY.key), server: makeServer(PAY.site, fetch, now), login: makeLogin(PAY.site), keep }),
});

/** Free builds are always open. */
const FREE = { status: "open", welcome: false } as const;
const nothing = () => () => {};
export const useAccess = (): Pick<PayState, "status" | "welcome"> => useSyncExternalStore<Pick<PayState, "status" | "welcome">>(pay?.subscribe ?? nothing, pay?.get ?? (() => FREE));

/** Only for the screens that exist when paying is on. */
export function usePay(): PayState & { pay: Pay } {
  if (!pay) throw new Error("Paying is switched off");
  return { ...useSyncExternalStore(pay.subscribe, pay.get), pay };
}
