import "../styles/components/finding-row.css";
import { h } from "../dom";
import { StatusPill, type PillTone } from "./status-pill";

/**
 * FindingRow (spec Q8GK0x): what a check does (optional Courier name + Victor description), the gap it closes
 * ('closes the gap' + text) and an optional StatusPill. A seam hairline on top.
 * `example: false` drops the pill column (step 05's narrower rows); `gapWidth` sizes the gap column (280 / 220).
 */
export interface FindingRowOpts {
  name?: string;
  how: string;
  gapKey: string;
  gap: string;
  pill?: { tone: PillTone; word: string; detail?: string };
  example?: boolean;
  gapWidth?: number;
  attrs?: Record<string, string>;
}

export function FindingRow(o: FindingRowOpts): HTMLElement {
  const gap = h("div", { class: "finding__gap" }, h("span", { class: "finding__gap-key" }, o.gapKey), h("span", { class: "finding__gap-text" }, o.gap));
  if (o.gapWidth != null) gap.style.width = `${o.gapWidth}px`;
  return h(
    "div",
    { class: "finding", ...o.attrs },
    h("div", { class: "finding__how" }, o.name ? h("span", { class: "finding__name" }, o.name) : null, h("p", { class: "finding__text" }, o.how)),
    gap,
    o.example === false ? null : h("div", { class: "finding__example" }, o.pill ? StatusPill(o.pill) : null),
  );
}
