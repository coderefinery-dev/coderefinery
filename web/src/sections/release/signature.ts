import { h } from "../../dom";
import { drawBox } from "../../motion/draw";
import type { CommandToken } from "../../components/command-box";

/**
 * The release command box (design "Footer Command": slab, 1 px molten border, `$` + tokens). Built locally: the shared
 * CommandBox `stamp` variant is the hero's install tag (title, inner block, note), not this plain compact box.
 * Click or Enter / Space copies; "copied" shows 1.5 s at the right. Border = drawBox (item `i`), content = item `i + 1`.
 */
export function SignatureCommand(o: { command: string; tokens: readonly CommandToken[]; i: number }): HTMLElement {
  const copied = h("span", { class: "sig__copied", "aria-live": "polite" });
  const content = h(
    "div",
    { class: "sig__content", "data-i": o.i + 1 },
    h("span", { class: "sig__prompt", "aria-hidden": "true" }, "$"),
    h("code", { class: "sig__command" }, ...o.tokens.map((t) => h("span", { class: `sig__tok${t.tone ? ` sig__tok--${t.tone}` : ""}` }, t.text))),
    copied,
  );
  const el = h("button", { class: "sig", type: "button", "aria-label": `copy: ${o.command}`, "data-proximity": "secondary", "data-i": o.i }, content);
  drawBox(el, { stroke: "#ff6a1a", width: 1, ground: "#131417" });
  let timer: number | undefined;
  el.addEventListener("click", () => {
    copied.textContent = "copied";
    el.dataset.copied = "1";
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      copied.textContent = "";
      delete el.dataset.copied;
    }, 1500);
    // clipboard unavailable (insecure context): the state still shows
    void navigator.clipboard?.writeText(o.command).catch(() => {});
  });
  return el;
}
