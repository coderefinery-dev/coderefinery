import { h } from "../dom";

/**
 * Primary button (README "Primary button"): molten fill, coke label. It is a lamp (`data-lamp="cta"`): inside a
 * reveal item it waits in ash and switches on when the item has entered; settled it is on (the frame).
 */
export function PrimaryButton(o: { label: string; href: string }): HTMLAnchorElement {
  return h("a", { class: "btn", href: o.href, rel: "noopener", "data-lamp": "cta", "data-proximity": "primary" }, h("span", { class: "btn__label" }, o.label));
}

/** Quiet command box (README "Quiet command box"): the command in ingot; a click copies it ("copied" for 1.5 s). */
export function QuietCommand(o: { command: string }): HTMLButtonElement {
  const copied = h("span", { class: "cmd__copied", "aria-live": "polite" });
  const el = h("button", { class: "cmd", type: "button", "aria-label": `copy: ${o.command}`, "data-proximity": "secondary" }, h("code", { class: "cmd__text" }, o.command), copied);
  let timer: number | undefined;
  el.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(o.command);
    } catch {
      /* clipboard unavailable (insecure context): still show the state */
    }
    copied.textContent = "copied";
    el.dataset.copied = "1";
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      copied.textContent = "";
      delete el.dataset.copied;
    }, 1500);
  });
  return el;
}

/** The actions row: the primary button and, optionally, the install command. */
export function Actions(o: { button: { label: string; href: string }; command?: string }): HTMLElement {
  return h("div", { class: "actions" }, PrimaryButton(o.button), o.command ? QuietCommand({ command: o.command }) : null);
}
