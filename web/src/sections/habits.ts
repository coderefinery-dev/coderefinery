import "../styles/sections/habits.css";
import { SourceLink } from "../components/source-link";
import { h } from "../dom";
import { copy, type Habit } from "./habits/copy";
import type { SectionDef } from "./types";

/**
 * habits (Pen riZAD "02b · why agents miss it"), between why and the walkthrough: the text column (label, h2, lead)
 * over the free column (the liquid rests top right), then a row of three habits across both columns, each under a
 * hairline: number label, h3, body, an optional figure (73%, Martian Mono in slag, no glow), a small note and its
 * source. Reveal: the label and the h2 are main items (they arrive while the stage enters); the lead and the three
 * habits stagger in during the glide; the 73% runs the speed counter as its habit lands.
 */
const heights = { final: 900 } as const;

function HabitEl(x: Habit, i: number): HTMLElement {
  return h(
    "article",
    { class: "habit", "data-i": i },
    h("p", { class: "t-label t-label--molten" }, x.n),
    h("h3", { class: "t-h3 habit__title" }, x.title),
    h("p", { class: "t-body habit__body" }, x.body),
    x.figure ? h("p", { class: "habit__num", "data-count": "" }, x.figure) : null,
    h("p", { class: "t-small habit__note" }, x.note),
    x.source ? h("p", { class: "habit__src" }, SourceLink(x.source)) : null,
  );
}

export const habits: SectionDef = {
  key: "habits",
  states: ["final"],
  defaultState: "final",
  heights,
  mount(root) {
    const el = h(
      "section",
      { class: "sec sec-habits", "data-section": "habits", "aria-label": copy.title },
      h(
        "div",
        { class: "grid habits__grid", "data-reveal": "" },
        h(
          "div",
          { class: "habits__top" },
          h(
            "div",
            { class: "col-text habits__text" },
            h("p", { class: "t-label t-label--molten", "data-i": 0, "data-main": "" }, copy.label),
            h("h2", { class: "t-h2", "data-i": 1, "data-main": "" }, copy.title),
            h("p", { class: "t-lead habits__lead", "data-i": 2 }, copy.lead),
          ),
          h("div", { class: "col-free" }, h("div", { class: "col-free__forge" })),
        ),
        h("div", { class: "habits__list" }, ...copy.habits.map((x, i) => HabitEl(x, 3 + i))),
      ),
    );
    root.replaceChildren(el);
  },
};
