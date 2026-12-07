import { h } from "../dom";

/**
 * Highlight: a line the page wants read, molten 2 px bar on the left over the molten tint (--tint-molten).
 * Inside a reveal item the tint wipes in from the left and the text follows (both read the item's --p).
 * `data-i` etc. go on the returned element; `className` places it in the section's layout.
 */
export function Highlight(text: string, opts: { className?: string; attrs?: Record<string, string> } = {}): HTMLElement {
  const el = h("span", { class: `hl${opts.className ? ` ${opts.className}` : ""}`, "data-highlight": "", ...opts.attrs }, h("span", { class: "hl__text" }, text));
  return el;
}
