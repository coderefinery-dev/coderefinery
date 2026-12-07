import "../styles/components/status-pill.css";
import { h } from "../dom";

/** pass (ingot) · warn (ember) · fail (slag, glows) · neutral (ash: FILED, UNCHECKED) */
export type PillTone = "pass" | "warn" | "fail" | "neutral";

/**
 * StatusPill (spec Q8GK0x): square + word (Martian 11) + an optional detail line (Courier 12 ash). The verdict is a
 * lamp (`data-lamp=<tone>`): it switches on last (reveal.ts inside a reveal item, or `lampOn` from the section); only
 * FAIL glows. Settled / outside any reveal item it is on.
 */
export function StatusPill(opts: { tone: PillTone; word: string; detail?: string; className?: string }): HTMLElement {
  return h(
    "div",
    { class: `pill${opts.className ? ` ${opts.className}` : ""}` },
    h("span", { class: "pill__verdict", "data-lamp": opts.tone }, h("i", { class: "pill__mark", "aria-hidden": "true" }), h("span", { class: "pill__word" }, opts.word)),
    opts.detail ? h("span", { class: "pill__detail" }, opts.detail) : null,
  );
}
