import "../styles/sections/hero.css";
import { PrimaryButton, QuietCommand } from "../components/action";
import { SiteBar } from "../components/site-bar";
import { Terminal, typeLines } from "../components/terminal";
import { h } from "../dom";
import { lampOn } from "../motion/lamp";
import { copy } from "./hero/copy";
import type { SectionDef } from "./types";

/**
 * hero (Pen oOAl9): the nav, then the text column (label, the two-line display headline, lead, actions, note) and the
 * terminal at the top of the free column; the blobs rest below it (the forge). Strings in ./hero/copy.ts.
 *
 * Load entrance, once, on the clock (it has no scroll enter): the headline lines one by one, then lead, actions and
 * note; the terminal types once (~1.2 s, terminal.ts TYPE_MS) and then the CTA lamp switches on. The hero has no
 * hold: the first scroll down glides straight to the why section (glide.ts).
 */
const heights = { final: 900 } as const;
/** the text column's clock: item i at DELAY + i x STAGGER ms, DURATION each */
const STAGGER = 90;
const DURATION = 420;
/** the terminal starts typing once the headline and lead are in */
const TYPE_DELAY = 650;

export const hero: SectionDef = {
  key: "hero",
  states: ["final"],
  defaultState: "final",
  heights,
  mount(root, opts) {
    const term = Terminal({ lines: copy.terminal.lines, caption: copy.terminal.caption, label: copy.terminal.label });
    const button = PrimaryButton(copy.action);
    const text = h(
      "div",
      { class: "col-text hero__text", "data-reveal": "clock", "data-delay": 0, "data-stagger": STAGGER, "data-duration": DURATION },
      h("p", { class: "t-label t-label--molten", "data-i": 0 }, copy.label),
      h(
        "h1",
        { class: "hero__h1" },
        h("span", { class: "t-display hero__line", "data-i": 1 }, copy.headline[0]),
        " ",
        h("span", { class: "t-display hero__line hero__line--molten", "data-i": 2 }, copy.headline[1]),
      ),
      h("p", { class: "t-lead w-700", "data-i": 3 }, copy.lead),
      h("div", { class: "actions", "data-i": 4 }, button, QuietCommand({ command: copy.command })),
      h("p", { class: "t-note w-640", "data-i": 5 }, copy.note),
    );
    const el = h(
      "section",
      { class: "sec sec-hero", "data-section": "hero", "aria-label": copy.headline.join(" ") },
      SiteBar({ kind: "nav", links: copy.nav.links, label: copy.nav.label }),
      h("div", { class: "grid hero__grid" }, text, h("div", { class: "col-free" }, term.el, h("div", { class: "col-free__forge" }))),
    );
    root.replaceChildren(el);
    if (opts.settled) return;
    // the CTA lamp is the hero's own: it waits until the terminal has typed (reveal.ts skips data-lamp-own)
    button.dataset.lampOwn = "";
    button.dataset.lampWait = "";
    const typing = typeLines(term.lines, { delay: TYPE_DELAY });
    let live = true;
    void typing.done.then(() => live && lampOn(button, true));
    return () => {
      live = false;
      typing.cancel();
    };
  },
};
