import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";
import { hang } from "./shell/layout.ts";

/**
 * The browser's own modal dialog: it holds the focus, Escape closes it, and focus goes back to
 * whatever opened it. A click outside closes it too. `hangs` puts it under the button that opened it.
 */
export function Dialog({ label, class: name, hangs = false, onClose, children }: { label: string; class: string; hangs?: boolean; onClose: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  /** What opened it, or what stands in its place since the window changed its shape. */
  const opener = useRef<Element | null>(null);
  const hanging = useRef(hangs);
  hanging.current = hangs;
  const place = () => {
    const dialog = ref.current!;
    // Safari doesn't give a button the focus when it is clicked, so the open one is looked for by what it says it is.
    opener.current = document.querySelector('button[aria-haspopup="dialog"][aria-expanded="true"]') ?? opener.current;
    const button = opener.current;
    Object.assign(dialog.style, { margin: "", left: "", top: "", maxHeight: "" });
    if (!hanging.current || !(button instanceof HTMLElement) || button === document.body || !button.isConnected) return;
    const { left, top, most } = hang(button.getBoundingClientRect(), { width: dialog.offsetWidth, height: dialog.offsetHeight }, { width: window.innerWidth, height: window.innerHeight });
    Object.assign(dialog.style, { margin: "0", left: `${left}px`, top: `${top}px`, maxHeight: `${most}px` });
  };
  useLayoutEffect(() => {
    const dialog = ref.current!;
    opener.current = document.activeElement;
    dialog.showModal();
    place();
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("resize", place);
      dialog.close();
      const from = opener.current;
      // The screen behind it may have finished loading meanwhile, and then the link at its foot is another one.
      const back = from?.isConnected ? from : [...document.querySelectorAll(".foot button")].find((e) => e.textContent === from?.textContent);
      if (back instanceof HTMLElement) back.focus();
    };
  }, []);
  // A tablet that is turned gives the menu another button to hang from, or none.
  useLayoutEffect(place, [hangs]);
  return (
    <dialog ref={ref} class={name} aria-label={label} onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === ref.current) onClose(); }}>
      {children}
    </dialog>
  );
}
