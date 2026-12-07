import { h } from "../dom";

/**
 * CommandTag: the name of the command that answers a pain (measure, assay, refine, gate). A molten 1 px outline box,
 * Courier 14. It is a lamp (`data-lamp="stop"`, colour only, no glow here): inside a reveal item it is ash until the
 * item has revealed, then switches on; settled it is on.
 */
export function CommandTag(label: string): HTMLElement {
  return h("span", { class: "ctag", "data-lamp": "stop" }, label);
}
