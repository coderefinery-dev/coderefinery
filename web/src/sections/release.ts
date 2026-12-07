import "../styles/sections/release.css";
import { h } from "../dom";
import { Beam } from "../motion/beam";
import { copy } from "./release/copy";
import { SignatureCommand } from "./release/signature";
import type { SectionDef } from "./types";

/**
 * release: close: install, checked by CI. Pen node vsae3.
 * Reveal (driven by the section's P): eyebrow + headline lines (main) -> command box (border draws, then content) ->
 * the rule under it (beam, ash, 1 px) -> caption. Proximity glow on the command box.
 */
const heights = { final: 333 } as const;

export const release: SectionDef = {
  key: "release",
  states: ["final"],
  defaultState: "final",
  heights,
  mount(root, opts) {
    const state = opts.state ?? this.defaultState;
    const rule = Beam({ tone: "ash", className: "release__rule" });
    rule.dataset.i = "5";
    const el = h(
      "section",
      { class: "sec sec-release", "data-section": "release", "data-state": state, "data-reveal": "" },
      h(
        "div",
        { class: "release__copy" },
        h("div", { class: "release__eyebrow", "data-i": "0", "data-main": "" }, copy.eyebrow),
        h("h2", { class: "release__lines" }, h("span", { class: "release__line", "data-i": "1", "data-main": "" }, copy.lines[0]), h("span", { class: "release__line release__line--ash", "data-i": "2", "data-main": "" }, copy.lines[1])),
      ),
      h(
        "div",
        { class: "release__sign" },
        SignatureCommand({ command: copy.command, tokens: copy.tokens, i: 3 }),
        rule,
        h("div", { class: "release__caption", "data-i": "6" }, copy.caption),
      ),
    );
    root.replaceChildren(el);
  },
};
