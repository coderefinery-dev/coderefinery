import { h } from "../../dom";
import { StepTabs } from "../../components/step-tabs";
import { setStepPose } from "../../page/forge";
import { onFrame } from "../../page/loop";
import { timeline } from "../../page/timeline";
import { buildBody } from "./body";
import { copy } from "./copy";

/**
 * steps on the narrow page (no stage, no hold). One tab rail at the top, a horizontal scroller: an index, a tap
 * scrolls to that step. Then the five steps stacked, each under its own step mark (the tab's number, key and title,
 * drawn as the active tab). Live: each step is a reveal group (the mark, then its body's items in reading order; the
 * lamps switch on when their row is in) driven by the item's own place in the viewport (reveal.ts view mode), and the
 * step whose mark has passed ACTIVE_AT of the viewport is the active one: the rail follows it and so does the forge
 * (setStepPose). Settled: everything in, step 01 active.
 */
export const ACTIVE_AT = 0.5;

function mark(k: number): HTMLElement {
  const t = copy.tabs[k - 1]!;
  return h(
    "p",
    { class: "steps__mark", "data-i": "0" },
    h("span", { class: "steps__mark-meta" }, h("span", { class: "steps__mark-num" }, t.num), h("span", { class: "steps__mark-key" }, t.key)),
    h("span", { class: "steps__mark-title" }, t.title),
  );
}

export function mountNarrow(el: HTMLElement, head: HTMLElement, live: boolean): (() => void) | void {
  el.dataset.mode = "narrow";
  const stacks = copy.steps.map((step, i) => {
    const k = i + 1;
    const body = buildBody(step, k);
    const stack = h("div", { class: "steps__stack", "data-stack": k }, mark(k), body.el);
    if (live) {
      // one reveal group per step: the mark (0), then the body's items in reading order
      stack.dataset.reveal = "";
      body.items.forEach((it, j) => (it.dataset.i = String(j + 1)));
    }
    return stack;
  });
  const tabs = StepTabs({
    tabs: copy.tabs,
    active: 1,
    doneLabel: copy.done,
    label: copy.tabsLabel,
    role: "nav",
    onSelect: (k) => stacks[k - 1]!.scrollIntoView({ block: "start", behavior: live ? "smooth" : "auto" }),
  });
  // live: the title and the note reveal as one group too
  if (live) head.dataset.reveal = "";
  el.append(head, h("div", { class: "steps__rail", "data-scroller": "" }, tabs.el), ...stacks);
  if (!live) return;

  // the step in view: the last one whose top has passed ACTIVE_AT of the viewport (tops measured on layout only)
  let tops: number[] = [];
  const measure = () => {
    const y = window.scrollY;
    tops = stacks.map((s) => s.getBoundingClientRect().top + y);
  };
  measure();
  const offLayout = timeline.onLayout(measure);
  let k = 0;
  const offFrame = onFrame((f) => {
    let next = 1;
    tops.forEach((t, i) => {
      if (f.y + ACTIVE_AT * f.fit.vh >= t) next = i + 1;
    });
    if (next === k) return false;
    k = next;
    el.dataset.active = String(k);
    tabs.setActive(k);
    tabs.setBeam(k - 1, k);
    tabs.setGlow(k === 5);
    setStepPose(k);
    return false;
  });
  return () => {
    offLayout();
    offFrame();
  };
}
