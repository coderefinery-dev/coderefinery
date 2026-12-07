import "../styles/sections/legacy.css";
import { h } from "../dom";
import { Beam } from "../motion/beam";
import { CodePanel } from "../components/code-panel";
import { copy } from "./legacy/copy";
import type { SectionDef } from "./types";

/**
 * legacy: old debt never blocks; overrule on the record. Pen node qecUi.
 * Reveal (driven by the section's P, reversible): headline lines (main) -> body -> stats (figures count) -> command lines ->
 * diff (tint.ingot wipes in, its + lines with it) -> record steps (stagger, top rules drawn in their tone).
 */
const heights = { final: 589 } as const;

export const legacy: SectionDef = {
  key: "legacy",
  states: ["final"],
  defaultState: "final",
  heights,
  mount(root, opts) {
    const state = opts.state ?? this.defaultState;
    let n = 0;
    const i = () => String(n++);

    // letter-spacing switches font ligatures off; the design keeps the fi ligature, so each "fi" keeps its own tracking
    const ligate = (text: string) => text.split(/(fi)/).map((t) => (t === "fi" ? h("span", { class: "legacy__lig" }, t) : t));
    const headline = h(
      "h2",
      { class: "legacy__headline" },
      ...copy.headline.map((l, k) => h("span", { class: k === 2 ? "legacy__line legacy__line--molten" : "legacy__line", "data-i": i(), "data-main": "" }, ...ligate(l))),
    );
    const lead = h("p", { class: "legacy__lead", "data-i": i() }, copy.lead);
    const stats = h(
      "div",
      { class: "legacy__stats", "data-i": i() },
      ...copy.stats.map((s) => h("div", { class: "legacy__stat" }, h("div", { class: "legacy__value", "data-tone": s.tone, "data-count": "" }, s.value), h("div", { class: "legacy__label" }, s.label))),
    );
    const source = h("div", { class: "legacy__source", "data-i": i() }, copy.source);

    const command = CodePanel({ lines: copy.command, size: 15, reveal: { i: n++ } });
    const diff = CodePanel({ variant: "diff", head: { file: copy.diff.file, tag: copy.diff.tag }, lines: copy.diff.lines, size: 13, reveal: { i: n } });
    n += 2;
    const steps = h(
      "div",
      { class: "legacy__steps" },
      ...copy.steps.map((s) => {
        const rule = Beam({ thickness: 2, className: "legacy__rule" });
        rule.style.setProperty("--beam-c", s.color);
        return h("div", { class: "legacy__step", "data-i": i() }, rule, h("div", { class: "legacy__step-name", style: `color:${s.color}` }, s.name), h("div", { class: "legacy__step-text" }, s.text));
      }),
    );

    const el = h(
      "section",
      { class: "sec sec-legacy", "data-section": "legacy", "data-state": state, "data-reveal": "" },
      h("div", { class: "legacy__copy" }, headline, lead, stats, source),
      h("div", { class: "legacy__record" }, command, diff, steps),
    );
    root.replaceChildren(el);
  },
};
