import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";
import { hang } from "./shell/layout.ts";

/**
 * The browser's own modal dialog: it holds the focus, Escape closes it, and focus goes back to
 * whatever opened it. A click outside closes it too. `hangs` puts it under the button that opened it.
 */
export function Dialog({ label, class: name, hangs = false, onClose, children }: { label: string; class: string; hangs?: boolean; onClose: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    // Safari doesn't give a button the focus when it is clicked, so the open one is looked for by what it says it is.
    const opener = document.querySelector<HTMLElement>('button[aria-haspopup="dialog"][aria-expanded="true"]') ?? document.activeElement;
    dialog.showModal();
    const place = () => {
      const button = opener instanceof HTMLElement && opener !== document.body && opener.isConnected ? opener.getBoundingClientRect() : undefined;
      if (!hangs || !button) return;
      dialog.style.maxHeight = "";
      const { left, top, most } = hang(button, { width: dialog.offsetWidth, height: dialog.offsetHeight }, { width: window.innerWidth, height: window.innerHeight });
      Object.assign(dialog.style, { margin: "0", left: `${left}px`, top: `${top}px`, maxHeight: `${most}px` });
    };
    place();
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("resize", place);
      dialog.close();
      // The screen behind it may have finished loading meanwhile, and then the link at its foot is another one.
      const back = opener?.isConnected ? opener : [...document.querySelectorAll(".foot button")].find((e) => e.textContent === opener?.textContent);
      if (back instanceof HTMLElement) back.focus();
    };
  }, []);
  return (
    <dialog ref={ref} class={name} aria-label={label} onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === ref.current) onClose(); }}>
      {children}
    </dialog>
  );
}
