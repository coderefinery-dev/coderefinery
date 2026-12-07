import "../styles/sections/setup.css";
import { h } from "../dom";
import { CodePanel } from "../components/code-panel";
import { LevelColumn, LevelTag } from "../components/level-tag";
import { copy } from "./setup/copy";
import type { SectionDef } from "./types";

/**
 * setup: one call per suite; the CI workflow. Pen node aM08f.
 * Reveal (driven by the section's P, reversible): headline lines (main) -> lead -> table rows (stagger) -> levels ->
 * CI panel border draws -> its header -> its code lines -> fact rows. Items are numbered with `data-i` across the
 * section.
 */
const heights = { final: 721 } as const;

export const setup: SectionDef = {
  key: "setup",
  states: ["final"],
  defaultState: "final",
  heights,
  mount(root, opts) {
    const state = opts.state ?? this.defaultState;
    let n = 0;
    const i = () => String(n++);

    const head = h(
      "div",
      { class: "setup__head" },
      h(
        "h2",
        { class: "setup__headline" },
        h("span", { class: "setup__line", "data-i": i(), "data-main": "" }, copy.headline[0]),
        h("span", { class: "setup__line setup__line--molten", "data-i": i(), "data-main": "" }, copy.headline[1]),
      ),
      h("p", { class: "setup__lead", "data-i": i() }, copy.lead),
    );

    const table = h(
      "div",
      { class: "setup__table", role: "table", "data-scroller": "" },
      h("div", { class: "setup__row setup__row--head", role: "row", "data-i": i() }, ...copy.columns.map((c, k) => h("div", { class: `setup__col setup__col--${k}`, role: "columnheader" }, c))),
      ...copy.suites.map((s) =>
        h(
          "div",
          { class: "setup__row", role: "row", "data-i": i() },
          h("div", { class: "setup__col setup__col--0 setup__project", role: "cell" }, s.project),
          h("div", { class: "setup__col setup__col--1 setup__suite", role: "cell" }, s.suite),
          h("div", { class: "setup__col setup__col--2", role: "cell" }, LevelTag(s.level, s.word)),
          h("div", { class: "setup__col setup__col--3 setup__command", role: "cell" }, s.command),
        ),
      ),
    );
    const levels = h("div", { class: "setup__levels", "data-i": i() }, ...copy.levels.map((l) => LevelColumn(l.level, l.word, l.text)));
    const panelAt = n++;
    const panel = CodePanel({
      head: { file: copy.ci.file, tag: copy.ci.tag },
      lines: copy.ci.lines,
      facts: copy.ci.facts,
      reveal: { i: panelAt, draw: { stroke: "#26282e", ground: "#131417" } },
    });
    panel.classList.add("setup__ci");

    const el = h(
      "section",
      { class: "sec sec-setup", "data-section": "setup", "data-state": state, "data-reveal": "" },
      head,
      h("div", { class: "setup__body" }, h("div", { class: "setup__suites" }, table, levels), panel),
    );
    root.replaceChildren(el);
  },
};
