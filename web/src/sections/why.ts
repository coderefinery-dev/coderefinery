import "../styles/sections/why.css";
import { Figure } from "../components/figure";
import { h } from "../dom";
import { copy } from "./why/copy";
import type { SectionDef } from "./types";

/**
 * why (Pen HaVA0): the mirrored grid, the free column on the left (the forge's liquid rests there), the text column on
 * the right: h2, lead, four sourced figures in a 2 x 2 grid (the hot ones in slag with a glow), Kiran's quote.
 * Reveal: h2 on enter, then the lead and the figures row by row (each runs its speed counter as it lands).
 */
const heights = { final: 900 } as const;

export const why: SectionDef = {
  key: "why",
  states: ["final"],
  defaultState: "final",
  heights,
  mount(root) {
    const rows = copy.figures.map((row) => h("div", { class: "figs" }, ...row.map((f) => Figure(f))));
    const text = h(
      "div",
      { class: "col-text why__text", "data-reveal": "" },
      h("h2", { class: "t-h2", "data-i": 0 }, copy.title),
      h("p", { class: "t-lead why__lead", "data-i": 1 }, copy.lead),
      h("div", { class: "why__figs" }, ...rows),
      h("p", { class: "why__quote", "data-i": 6 }, h("a", { class: "t-small why__quote-link", href: copy.quote.href, target: "_blank", rel: "noopener noreferrer" }, copy.quote.text)),
    );
    // the figures are items 2..5, row by row
    rows.flatMap((r) => [...r.children] as HTMLElement[]).forEach((f, i) => (f.dataset.i = String(2 + i)));
    const el = h(
      "section",
      { class: "sec sec-why", "data-section": "why", "aria-label": copy.title },
      h("div", { class: "grid why__grid" }, h("div", { class: "col-free why__free" }, h("div", { class: "col-free__forge" })), text),
    );
    root.replaceChildren(el);
  },
};
