import { h } from "../../dom";
import { FindingRow } from "../../components/finding-row";
import { HoldStamp } from "../../components/hold-stamp";
import { copy, type Step } from "./copy";

/**
 * One step body (Pen "Step 0k" / "Step 05 · hold point"). Swap items (data-sw, in reading order): lead, quote, rows;
 * step 05: title, quote, lead, rows, the stamp's frame (draw preset), the stamp's content. Lamps (status pills, STOP)
 * come after the items.
 */
export interface StepBody {
  el: HTMLElement;
  items: HTMLElement[];
  lamps: HTMLElement[];
  /** step 05: the stamp's frame (its --p draws the border, then the ground) */
  stamp: HTMLElement | null;
}

const sw = (el: HTMLElement, items: HTMLElement[]) => {
  el.dataset.sw = "";
  items.push(el);
  return el;
};

export function buildBody(step: Step, k: number, panel: { id?: string; labelledBy?: string } = {}): StepBody {
  const items: HTMLElement[] = [];
  let stamp: HTMLElement | null = null;
  let inner: HTMLElement;
  if (step.kind === "plain") {
    const lead = h("p", { class: "steps__lead" }, step.lead);
    const head = step.chip
      ? h("div", { class: "steps__op" }, h("span", { class: "steps__chip" }, h("code", {}, step.chip)), lead)
      : h("div", { class: "steps__op" }, lead);
    const opHead = sw(head, items);
    const quote = sw(h("p", { class: "steps__quote" }, step.quote), items);
    const rows = step.rows.map((r) => sw(FindingRow({ ...r, gapKey: copy.gapKey }), items));
    inner = h("div", { class: "steps__inner" }, h("div", { class: "steps__step-head" }, opHead), quote, h("div", { class: "steps__rows" }, ...rows));
  } else {
    const title = sw(h("h3", { class: "steps__gate-title" }, step.title), items);
    const quote = sw(h("p", { class: "steps__quote" }, step.quote), items);
    const lead = sw(h("p", { class: "steps__lead" }, step.lead), items);
    const rows = step.rows.map((r) => sw(FindingRow({ ...r, gapKey: copy.gapKey, example: false, gapWidth: 220 }), items));
    // a coke ground (86 %): the tag stays legible over the forge's block, which still shows through (frames: coke on coke)
    const tag = HoldStamp({ ...step.stamp, ground: "#0b0c0edb", className: "steps__stamp" });
    stamp = sw(tag.el, items);
    sw(tag.content, items);
    inner = h(
      "div",
      { class: "steps__gate" },
      h("div", { class: "steps__gate-copy" }, title, quote, lead, h("div", { class: "steps__rows" }, ...rows)),
      tag.el,
    );
  }
  const el = h("div", { class: "steps__body", "data-step": k }, inner);
  if (panel.id) {
    el.id = panel.id;
    el.setAttribute("role", "tabpanel");
    if (panel.labelledBy) el.setAttribute("aria-labelledby", panel.labelledBy);
  }
  const lamps = [...el.querySelectorAll<HTMLElement>("[data-lamp]")];
  return { el, items, lamps, stamp };
}
