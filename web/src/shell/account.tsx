// The way to the account and out of it, on the start screen and the map. Only in the paid build, where everyone who sees the map has signed in.
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { Dialog } from "../dialog.tsx";
import { CloseIcon, LeaveIcon, PersonIcon } from "../icons.tsx";
import { getState } from "../store.ts";

declare const __PAID__: boolean;

export function AccountButton() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const { phone } = getState();
  // A phone that is turned has another layout, which can have no button here. A menu left in it would be hidden, and hold the page.
  useEffect(() => setOpen(false), [phone]);
  // Before it is painted, and once at the start: the window can change between the press and the menu.
  useLayoutEffect(() => {
    if (!open) return;
    const check = () => { if (!button.current?.offsetParent) setOpen(false); };
    window.addEventListener("resize", check);
    check();
    return () => window.removeEventListener("resize", check);
  }, [open]);
  if (!__PAID__) return null;
  return (
    <>
      <button type="button" class="you" ref={button} aria-label="Your account" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}><PersonIcon /></button>
      {open && <Choices close={() => setOpen(false)} />}
    </>
  );
}

function Choices({ close }: { close: () => void }) {
  const { phone } = getState();
  const [step, setStep] = useState<"" | "leaving" | "failed">("");
  const leave = async () => {
    if (step === "leaving") return;
    setStep("leaving");
    try {
      const res = await fetch("/api/auth/sign-out", { method: "POST", cache: "no-store", signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error();
      location.replace("/");
    } catch {
      setStep("failed");
    }
  };
  return (
    <Dialog label="Your account" class={phone ? "menu up" : "menu yours"} hangs={!phone} onClose={close}>
      {phone && <div class="head"><h2 tabIndex={-1} autofocus>Your account</h2><button type="button" class="shut" aria-label="Close" onClick={close}><CloseIcon /></button></div>}
      <div class="options">
        <a class="option" href="/account"><PersonIcon />Account and subscription</a>
        <button type="button" class="option" aria-disabled={step === "leaving"} onClick={leave}><LeaveIcon />{step === "leaving" ? "Signing out" : "Sign out"}</button>
        {step === "failed" && <p class="say" role="alert">We couldn't sign you out. Please try again.</p>}
      </div>
    </Dialog>
  );
}
