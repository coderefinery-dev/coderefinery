import "../styles/sections/trust.css";
import { Figure } from "../components/figure";
import { h } from "../dom";
import { copy } from "./trust/copy";
import type { SectionDef } from "./types";

/**
 * trust (Pen iJBc0): h2, one figure row across both columns (a datasheet row: 81 of 92, 6 of 34 hot, 88% with its
 * caveat), the limits line, the Thoughtworks line. The wide plate rests low right, under the figures. Motion: the
 * reveal and the counters only.
 */
const heights = { final: 900 } as const;

export const trust: SectionDef = {
  key: "trust",
  states: ["final"],
  defaultState: "final",
  heights,
  mount(root) {
    const figs = copy.figures.map((f, i) => {
      const el = Figure(f);
      el.dataset.i = String(1 + i);
      return el;
    });
    const el = h(
      "section",
      { class: "sec sec-trust", "data-section": "trust", "aria-label": copy.title },
      h(
        "div",
        { class: "grid trust__grid", "data-reveal": "" },
        h("h2", { class: "t-h2 trust__title", "data-i": 0 }, copy.title),
        h("div", { class: "figs trust__figs" }, ...figs),
        h("p", { class: "t-body trust__limits", "data-i": 4 }, copy.limits),
        h("p", { class: "trust__radar", "data-i": 5 }, h("a", { class: "t-small trust__radar-link", href: copy.radar.href, target: "_blank", rel: "noopener noreferrer" }, copy.radar.text)),
      ),
    );
    root.replaceChildren(el);
  },
};
