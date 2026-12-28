import "../styles/sections/setup.css";
import { Actions } from "../components/action";
import { Terminal } from "../components/terminal";
import { h } from "../dom";
import { copy } from "./setup/copy";
import type { SectionDef } from "./types";

/**
 * setup (Pen unJ5z): h2, lead, the main action ("Copy the CI workflow") and the agent-skill note in the text column;
 * the CI snippet, its caption and the cache note bottom-aligned in the free column. The brick rests low left, under
 * the short text column. Reveal: h2 on enter, lead, the button (its lamp lights), the note, then the snippet line by
 * line, the caption and the cache note.
 */
const heights = { final: 900 } as const;

export const setup: SectionDef = {
  key: "setup",
  states: ["final"],
  defaultState: "final",
  heights,
  mount(root) {
    const s = copy.snippet;
    const term = Terminal({ lines: s.lines, caption: s.caption, label: s.label });
    term.box.classList.add("setup__snippet");
    term.box.dataset.i = "4";
    term.lines.forEach((l, i) => (l.dataset.i = (4 + (i + 1) / (term.lines.length + 2)).toFixed(3)));
    if (term.caption) term.caption.dataset.i = "5";
    const actions = Actions({ button: copy.action });
    actions.dataset.i = "2";
    const el = h(
      "section",
      { class: "sec sec-setup", "data-section": "setup", "aria-label": copy.title },
      h(
        "div",
        { class: "grid", "data-reveal": "" },
        h(
          "div",
          { class: "col-text" },
          h("h2", { class: "t-h2", "data-i": 0 }, copy.title),
          h("p", { class: "t-lead w-700", "data-i": 1 }, copy.lead),
          actions,
          h("p", { class: "t-note w-640", "data-i": 3 }, copy.note),
        ),
        h("div", { class: "col-free" }, h("div", { class: "col-free__forge" }), term.el, h("p", { class: "t-note", "data-i": 6 }, copy.cache)),
      ),
    );
    root.replaceChildren(el);
  },
};
