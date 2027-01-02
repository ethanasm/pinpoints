// Remembers that someone went from here to pay, so that they are thanked once, on the first page they
// open after it. It stays in this browser and says nothing about who they are.
const KEY = "pinpoints-subscribing";
/** Stripe's payment page closes after a day, so nothing bought later comes from it. */
const LASTS = 2 * 86_400_000;

/** Calls back when another tab of this browser goes to pay. */
export const onPaying = (heard: () => void) => {
  const listen = (e: StorageEvent) => { if (e.key === KEY && e.newValue) heard(); };
  addEventListener("storage", listen);
  return () => removeEventListener("storage", listen);
};

export const wentToPay = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch { /* Then the page thanks them in a line of text. */ } };
export const forgetPaying = () => { try { localStorage.removeItem(KEY); } catch { /* There was nothing. */ } };
export function mayHavePaid(): boolean {
  try { return Date.now() - Number(localStorage.getItem(KEY)) < LASTS; } catch { return false; }
}
