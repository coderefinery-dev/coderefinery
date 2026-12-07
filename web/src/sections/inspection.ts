import "../styles/sections/inspection.css";
import { Reading } from "../components/reading";
import { h } from "../dom";
import { copy } from "./inspection/copy";
import type { SectionDef } from "./types";

/**
 * inspection: six sourced readings in two rows of three, split by seam verticals.
 * Pen node vz6cC; strings and source URLs in ./inspection/copy.ts. One scroll-reveal group: head, then the readings
 * in order (each reveals its tag, figure (counted), label, source inside its own progress, see components.css).
 */
const heights = { final: 758 } as const;

export const inspection: SectionDef = {
  key: "inspection",
  states: ["final"],
  defaultState: "final",
  heights,
  mount(root, opts) {
    const state = opts.state ?? this.defaultState;
    const cell = (r: (typeof copy.readings)[number], n: number) =>
      h("div", { class: "insp__cell" }, withIndex(Reading(r), n + 1));
    const row = (from: number) => h("div", { class: "insp__row" }, ...copy.readings.slice(from, from + 3).map((r, i) => cell(r, from + i)));
    const el = h(
      "section",
      { class: "sec sec-inspection", "data-section": "inspection", "data-state": state, "data-reveal": "" },
      h(
        "header",
        { class: "insp__head", "data-i": 0 },
        h("h2", { class: "insp__headline" }, copy.headline),
        // narrow: one paragraph (the column decides the breaks)
        h("p", { class: "insp__lead" }, ...(opts.narrow ? [copy.lead.join(" ")] : copy.lead.flatMap((l, i) => (i ? [h("br"), l] : [l])))),
      ),
      row(0),
      row(3),
    );
    // narrow: the content's own height
    if (!opts.narrow) el.style.height = `${heights[state as keyof typeof heights]}px`;
    root.replaceChildren(el);
  },
};

function withIndex(el: HTMLElement, i: number): HTMLElement {
  el.dataset.i = String(i);
  return el;
}
