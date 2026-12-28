import { Rail } from "../../components/rail";
import { h } from "../../dom";
import { setBeatPose } from "../../page/forge";
import { onFrame } from "../../page/loop";
import { timeline } from "../../page/timeline";
import { buildBeat } from "./beat";
import { copy } from "./copy";

/**
 * The walkthrough on the narrow page (no stage, no hold): the label and the h2, the rail as an index (a tap scrolls
 * to that beat), then the three beats stacked, each under its own mark (the rail step drawn active) with its output
 * under its text. Live: each beat is a reveal group (view mode: the mark, its text items, its output; the output lines
 * light when their block is in), and the beat whose mark has passed ACTIVE_AT of the viewport drives the rail and the
 * forge (setBeatPose). Settled: everything in, beat 1 active.
 */
export const ACTIVE_AT = 0.5;

export function mountNarrow(el: HTMLElement, live: boolean): (() => void) | void {
  el.dataset.mode = "narrow";
  const stacks = copy.beats.map((b, i) => {
    const k = i + 1;
    const parts = buildBeat(b, k);
    const mark = h("p", { class: "wt__mark t-label t-label--molten", "data-i": "0" }, b.rail);
    const stack = h("div", { class: "wt__stack", "data-stack": k }, mark, parts.text, parts.out);
    if (live) {
      stack.dataset.reveal = "";
      parts.items.forEach((it, j) => (it.dataset.i = String(j + 1)));
    }
    return stack;
  });
  const rail = Rail({
    steps: copy.beats.map((b) => ({ label: b.rail })),
    active: 1,
    label: copy.railLabel,
    role: "nav",
    onSelect: (k) => stacks[k - 1]!.scrollIntoView({ block: "start", behavior: live ? "smooth" : "auto" }),
  });
  const head = h("div", { class: "wt__head", "data-reveal": live ? "" : undefined }, h("p", { class: "t-label t-label--molten" }, copy.label), h("h2", { class: "t-h2" }, copy.title), rail.el);
  el.append(h("div", { class: "grid wt__narrow" }, head, ...stacks));
  if (!live) return;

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
    rail.setActive(k);
    setBeatPose(k);
    return false;
  });
  return () => {
    offLayout();
    offFrame();
  };
}
