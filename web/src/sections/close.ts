import "../styles/sections/close.css";
import { Actions } from "../components/action";
import { SiteBar } from "../components/site-bar";
import { h } from "../dom";
import { copy } from "./close/copy";
import type { SectionDef } from "./types";

/**
 * close (Pen Mv8UZ): the text column centred vertically (h2, lead, the hero's actions again, note) and the footer.
 * The forge's bookend: the hero's framing, a full Damascus block right of centre turning once. Reveal: h2 on enter,
 * then lead and actions (the CTA lamp), the note; the footer is already there.
 */
const heights = { final: 900 } as const;

export const close: SectionDef = {
  key: "close",
  states: ["final"],
  defaultState: "final",
  heights,
  mount(root) {
    const actions = Actions({ button: copy.action, command: copy.command });
    actions.dataset.i = "2";
    const el = h(
      "section",
      { class: "sec sec-close", "data-section": "close", "aria-label": copy.title },
      h(
        "div",
        { class: "grid close__grid" },
        h(
          "div",
          { class: "col-text", "data-reveal": "" },
          h("h2", { class: "t-h2", "data-i": 0 }, copy.title),
          h("p", { class: "t-lead w-700", "data-i": 1 }, copy.lead),
          actions,
          h("p", { class: "t-note w-640", "data-i": 3 }, copy.note),
        ),
        h("div", { class: "col-free" }, h("div", { class: "col-free__forge" })),
      ),
      SiteBar({ kind: "footer", links: copy.footer.links, label: copy.footer.label }),
    );
    root.replaceChildren(el);
  },
};
