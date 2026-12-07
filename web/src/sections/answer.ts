import "../styles/sections/answer.css";
import { CommandTag } from "../components/command-tag";
import { Highlight } from "../components/highlight";
import { h } from "../dom";
import { Beam } from "../motion/beam";
import { copy } from "./answer/copy";
import type { SectionDef } from "./types";

/**
 * answer: what coderefinery is, the example, and each pain -> the check that answers it.
 * Pen node lwPZm; strings in ./answer/copy.ts. One reveal group (driven by the section's P) in reading order: the
 * headline lines (main: they show while the section slides in), body,
 * highlight, example rows, answer rows; inside a row: figure, arrow (beam, ash 1 px), claim, command tag (lamp).
 * Figures do not count here (they are recalled from the inspection section).
 */
const heights = { final: 1040 } as const;

let order = 0;
/** next reveal rank, in reading order */
const next = () => String(order++);

function example(): HTMLElement {
  const e = copy.example;
  return h(
    "aside",
    { class: "ans__example" },
    h("p", { class: "ans__example-label", "data-i": next() }, e.label),
    h("p", { class: "ans__example-lead", "data-i": next() }, e.lead),
    ...e.files.map((f) =>
      h(
        "p",
        { class: "ans__file", "data-i": next() },
        h("span", { class: "ans__path" }, f.dir ? h("span", { class: "ans__dir" }, f.dir) : null, h("span", { class: "ans__name" }, f.name)),
        h("span", { class: "ans__meta" }, f.meta),
      ),
    ),
    h("p", { class: "ans__result", "data-i": next() }, h("span", { class: "ans__pass-mark", "aria-hidden": "true" }), h("code", { class: "ans__pass" }, e.result)),
  );
}

function arrow(): HTMLElement {
  return h("span", { class: "ans__arrow", "aria-hidden": "true" }, Beam({ tone: "ash" }), h("i", { class: "ans__arrow-head" }));
}

function row(r: (typeof copy.rows)[number]): HTMLElement {
  return h(
    "li",
    { class: "ans__row", "data-i": next(), "data-tool": r.tool },
    h("div", { class: "ans__problem" }, h("p", { class: "ans__figure" }, r.figure), h("p", { class: "ans__label" }, r.label)),
    arrow(),
    h("div", { class: "ans__claim" }, h("h3", { class: "ans__title" }, r.title), h("p", { class: "ans__text" }, r.body)),
    h("div", { class: "ans__tag" }, CommandTag(r.tool)),
  );
}

export const answer: SectionDef = {
  key: "answer",
  states: ["final"],
  defaultState: "final",
  heights,
  mount(root, opts) {
    const state = opts.state ?? this.defaultState;
    order = 0;
    const [first, second] = copy.headline;
    const el = h(
      "section",
      { class: "sec sec-answer", "data-section": "answer", "data-state": state, "data-reveal": "" },
      h(
        "div",
        { class: "ans__top" },
        h(
          "div",
          { class: "ans__copy" },
          h("h2", { class: "ans__headline" }, h("span", { class: "ans__line", "data-i": next(), "data-main": "" }, first), " ", h("span", { class: "ans__line ans__line--molten", "data-i": next(), "data-main": "" }, second)),
          h("div", { class: "ans__body" }, h("p", { class: "ans__lead", "data-i": next() }, copy.body), Highlight(copy.highlight, { className: "ans__highlight", attrs: { "data-i": next() } })),
        ),
        example(),
      ),
      h("ol", { class: "ans__map" }, ...copy.rows.map(row)),
    );
    // narrow: the content's own height
    if (!opts.narrow) el.style.height = `${heights[state as keyof typeof heights]}px`;
    root.replaceChildren(el);
  },
};
